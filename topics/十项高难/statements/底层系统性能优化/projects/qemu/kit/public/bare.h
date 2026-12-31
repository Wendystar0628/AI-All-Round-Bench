#pragma once
/* Optional stand-alone machine-mode test. No Linux, libc or system calls. */
typedef unsigned long u64;
static u64 probe(u64 seed);

asm(".section .text.start,\"ax\"\n"
    ".global _start\n_start:\n"
    "li sp,0x83fff000\n"
    "tail entry\n"
    ".text\n");

static void uart(char c) {
    volatile unsigned char *port = (volatile unsigned char *)0x10000000;
    while (!(port[5] & 32)) {}
    port[0] = c;
}

void entry(void) {
    u64 result = probe(BARE_SEED);
    const char *tag = "@BARE ";
    while (*tag) uart(*tag++);
    for (int i = 60; i >= 0; i -= 4)
        uart("0123456789abcdef"[(result >> i) & 15]);
    uart('\n');
    asm volatile("fence iorw,iorw" ::: "memory");
    *(volatile unsigned *)0x100000 = 0x5555;
    for (;;) asm volatile("wfi");
}
