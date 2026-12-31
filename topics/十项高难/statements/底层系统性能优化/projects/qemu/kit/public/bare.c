#include "bare.h"

static u64 probe(u64 seed) {
    u64 value = seed;
    for (unsigned i = 0; i < (1 << 20); i++)
        value = value * 6364136223846793005UL + 1442695040888963407UL;
    return value;
}
