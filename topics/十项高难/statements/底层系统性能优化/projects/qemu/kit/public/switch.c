#include "common.h"

enum { PAGESIZE = 4096, PROCESSES = 4, CHANGES = 64 };

static u64 execute(unsigned *code, unsigned imm, u64 x) {
    check(!SYS(226, code, PAGESIZE, 3));
    code[0] = (imm << 20) | 0x00050513; /* addi a0,a0,imm */
    code[1] = 0x00008067;               /* ret */
    check(!SYS(226, code, PAGESIZE, 5));
    check(!SYS(259, code, code+2, 0)); /* riscv_flush_icache */
    return ((u64 (*)(u64))code)(x);
}

static u64 run(unsigned round, const char *nonce, unsigned cpus) {
    static unsigned *code;
    static u64 previous;
    if (!code) code = map_rw(PAGESIZE, 0);
    u64 s = seed(round, nonce, cpus) ^ previous;
    u64 *results = map_rw(PAGESIZE, 1);
    previous = execute(code, round, s);
    for (unsigned i = 0; i < PROCESSES; i++) {
        long pid = SYS(220, 17, 0, 0);
        check(pid >= 0);
        if (!pid) {
            u64 x = ((u64 (*)(u64))code)(s + i);
            for (unsigned k = 0; k < CHANGES; k++)
                x = execute(code, (s + 17*i + k) & 2047, x);
            results[i] = x;
            finish(0);
        }
    }
    for (unsigned i = 0; i < PROCESSES; i++) reap(-1, 0);
    for (unsigned i = 0; i < PROCESSES; i++) previous = previous * 17 + results[i];
    check(((u64 (*)(u64))code)(s) == s + round);
    check(!SYS(215, results, PAGESIZE, 0));
    return previous;
}
