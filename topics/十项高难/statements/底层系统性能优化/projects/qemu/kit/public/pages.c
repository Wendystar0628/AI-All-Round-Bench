#include "common.h"

enum { N = 8192, PAGE = 4096 };

static u64 run(unsigned round, const char *nonce, unsigned cpus) {
    u64 s = seed(round, nonce, cpus);
    char *base = map_rw(N * PAGE, 0);
    for (unsigned i = 0; i < N; i++) *(u64 *)(base + i * PAGE) = s + i;
    check(!SYS(226, base, N * PAGE, 1)); /* PROT_READ */
    long pid = SYS(220, 17, 0, 0);
    check(pid >= 0);
    if (!pid) {
        *(volatile char *)(base + (s % N) * PAGE) = 1;
        finish(1);
    }
    reap(pid, 11); /* SIGSEGV */
    for (unsigned i = 0; i < N; i += 32) {
        long at = (long)(base + i * PAGE);
        check(call(222, at, PAGE, 3, 0x32, -1, 0) == at); /* MAP_FIXED */
        check(*(volatile u64 *)at == 0);
        *(u64 *)at = s ^ i;
    }
    u64 h = s;
    for (unsigned j = 0; j < N; j++) {
        unsigned i = (s + 1031 * j) % N;
        h = h * 31 + *(volatile u64 *)(base + i * PAGE);
    }
    check(!SYS(215, base, N * PAGE, 0));
    return h;
}
