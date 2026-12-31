#pragma once
#include "rv.h"

/* Include this header and implement run(). Globals persist between rounds. */
static u64 run(unsigned round, const char *nonce, unsigned cpus);
static void check(int ok) { if (!ok) finish(1); }

asm(".global _start\n_start:\nld a0,16(sp)\ntail main_rv\n");
void main_rv(const char *cpu_arg) {
    char nonce[33];
    nonce[32] = 0;
    for (unsigned round = 1;; round++) {
        int rc = transfer(0, 0, nonce, 32);
        if (!rc) finish(0);
        check(rc == 1);
        u64 result[4] = {run(round, nonce, cpu_arg[0] - '0'), 0, 0, 0};
        check(transfer(1, 1, result, sizeof result) == 1);
    }
}
