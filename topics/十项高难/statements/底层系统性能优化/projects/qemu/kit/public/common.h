#pragma once
#include "start.h"

static u64 seed(unsigned round, const char *nonce, unsigned cpus) {
    unsigned char data[32];
    long fd = SYS(56, -100, "/work/data", 0);
    check(fd >= 0 && transfer(0, fd, data, sizeof data) == 1);
    check(!SYS(57, fd, 0, 0));
    u64 s = round * 17 + cpus;
    for (int i = 0; i < 32; i++) s = s * 257 + (data[i] ^ nonce[i]);
    return s;
}

static void *map_rw(u64 bytes, int shared) {
    long p = call(222, 0, bytes, 3, shared ? 0x21 : 0x22, -1, 0);
    check(p >= 0);
    return (void *)p;
}

static void reap(long pid, int signal) {
    int status;
    check(SYS(260, pid, &status, 0) > 0);
    check(signal ? (status & 127) == signal : status == 0);
}
