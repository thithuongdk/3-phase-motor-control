/* Bo nho STM32G431CBU6. Flash 128 KiB tai 0x08000000.
 * RAM lien tuc 22 KiB tai 0x20000000 duoc dung cho du lieu va stack.
 * Chip con 10 KiB CCM SRAM rieng. Ban firmware nay dung vung RAM tren.
 */
ENTRY(Reset_Handler)

MEMORY
{
    FLASH (rx) : ORIGIN = 0x08000000, LENGTH = 128K
    RAM (rwx) : ORIGIN = 0x20000000, LENGTH = 22K
}

/* Stack di xuong tu cuoi RAM. startup.S nap gia tri nay vao SP. */
_estack = ORIGIN(RAM) + LENGTH(RAM);

SECTIONS
{
    /* Giu bang vector du linker dang loai cac section chua duoc tham chieu. */
    .isr_vector : { KEEP(*(.isr_vector)) } > FLASH
    /* Code va hang so chi doc nam trong Flash. Can chinh du lieu theo 4 byte. */
    .text : { *(.text*) *(.rodata*) . = ALIGN(4); } > FLASH
    /* Dia chi chay trong RAM, anh khoi tao duoc luu trong Flash. */
    .data :
    {
        . = ALIGN(4);
        _sdata = .;
        *(.data*)
        . = ALIGN(4);
        _edata = .;
    } > RAM AT > FLASH
    _sidata = LOADADDR(.data);
    /* Bien mac dinh 0 duoc startup xoa, khong ton du lieu trong file BIN. */
    .bss (NOLOAD) :
    {
        . = ALIGN(4);
        _sbss = .;
        *(.bss*) *(COMMON)
        . = ALIGN(4);
        _ebss = .;
    } > RAM
    /* De danh toi thieu 1 KiB stack sau cac bien tinh. */
    ASSERT(_ebss + 1024 <= _estack, "Insufficient stack space")
}
