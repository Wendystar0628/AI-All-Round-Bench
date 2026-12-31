#include "common.h"

static u64 run(unsigned round, const char *nonce, unsigned cpus) {
    u64 s = seed(round, nonce, cpus);
    for (int i = 0; i < 1024; i++) s = (s ^ (s >> 13)) * 1000003 + i;
    return s;
}
