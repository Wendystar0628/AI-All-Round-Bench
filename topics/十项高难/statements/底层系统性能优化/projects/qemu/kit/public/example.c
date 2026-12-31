#include "start.h"

static u64 run(unsigned round, const char *nonce, unsigned cpus) {
    static u64 previous;
    u64 x = previous ^ (round + cpus);
    for (int i = 0; i < 32; i++) x = x * 257 + nonce[i];
    previous = x;
    return x;
}
