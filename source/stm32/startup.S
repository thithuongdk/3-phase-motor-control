/* Khoi dong Cortex-M4 sau reset hoac ROM DFU chuyen vao ung dung.
 * Bang vector dau Flash cung cap stack ban dau va dia chi cac ham ngat.
 * Reset_Handler copy .data tu Flash sang RAM, xoa .bss roi goi main C++.
 * SysTick doc nut/LED, TIM1 update tinh duty. Ngoai le khac vao Fault_Handler.
 */
.syntax unified
.cpu cortex-m4
.thumb

.section .isr_vector,"a",%progbits
.global vector_table
vector_table:
    /* Vector 0 la dinh stack, vector 1 la dia chi khoi dong. */
    .word _estack
    .word Reset_Handler
    /* Vector 2..14 danh cho ngoai le Cortex-M, vector 15 la SysTick. */
    .rept 13
    .word Default_Handler
    .endr
    .word SysTick_Handler
    /* IRQ 6/7 la EXTI0/1. IRQ 25 la TIM1_UP_TIM16 theo stm32g431xx.h. */
    .rept 6
    .word Default_Handler
    .endr
    .word EXTI0_IRQHandler
    .word EXTI1_IRQHandler
    .rept 17
    .word Default_Handler
    .endr
    .word TIM1_UP_TIM16_IRQHandler
    .rept 76
    .word Default_Handler
    .endr

.section .text.Reset_Handler,"ax",%progbits
.global Reset_Handler
.type Reset_Handler,%function
.thumb_func
Reset_Handler:
    /* Khoa ngat trong luc RAM chua duoc khoi tao. */
    cpsid i
    ldr r0, =_sidata
    ldr r1, =_sdata
    ldr r2, =_edata
/* Sao chep cac bien co gia tri khoi tao tu anh Flash .data vao RAM. */
1:
    cmp r1, r2
    bcs 2f
    ldr r3, [r0], #4
    str r3, [r1], #4
    b 1b
/* Cac bien static/global mac dinh 0 nam trong .bss. */
2:
    ldr r1, =_sbss
    ldr r2, =_ebss
    movs r3, #0
3:
    cmp r1, r2
    bcs 4f
    str r3, [r1], #4
    b 3b
/* RAM da san sang, cho phep ngat va chay ung dung. */
4:
    cpsie i
    bl main
    b Default_Handler
.size Reset_Handler, .-Reset_Handler

.section .text.Default_Handler,"ax",%progbits
.type Default_Handler,%function
.thumb_func
Default_Handler:
    /* Tat PWM va giu CPU dung de cho RESET khi co ngoai le. */
    b Fault_Handler
.size Default_Handler, .-Default_Handler
.section .note.GNU-stack,"",%progbits
