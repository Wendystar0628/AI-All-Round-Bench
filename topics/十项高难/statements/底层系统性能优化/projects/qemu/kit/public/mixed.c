#include "common.h"

/* A file of records and a counting index on 10-bit keys.
   Each query reads a distinct posting list in (key, id) order. */
enum { N = 65536, K = 1024 };
struct row { unsigned id, value; };
static struct row records[N], ordered[N];
static unsigned offset[K+1], cursor[K];

static u64 run(unsigned round, const char *nonce, unsigned cpus) {
    u64 s = seed(round, nonce, cpus);
    for (unsigned k = 0; k <= K; k++) offset[k] = 0;
    for (unsigned i = 0; i < N; i++) {
        unsigned v = (s + 2654435761UL * i) >> 16;
        records[i] = (struct row){i, v};
        offset[1 + v % K]++;
    }
    for (unsigned k = 0; k < K; k++) {
        offset[k+1] += offset[k];
        cursor[k] = offset[k];
    }
    for (unsigned i = 0; i < N; i++)
        ordered[cursor[records[i].value % K]++] = records[i];

    long fd = call(56, -100, (long)"table", 2|64|512, 0600, 0, 0);
    check(fd >= 0 && transfer(1, fd, ordered, sizeof ordered) == 1);
    u64 h = s;
    for (unsigned k = s % 5; k < K; k += 5) {
        unsigned count = offset[k+1] - offset[k];
        unsigned bytes = count * sizeof(struct row);
        check(call(67,fd,(long)records,bytes,offset[k]*sizeof(struct row),0,0) == bytes);
        for (unsigned j = 0; j < count; j++) {
            check(records[j].value % K == k && (!j || records[j-1].id < records[j].id));
            h = h * 31 + records[j].id + ((u64)records[j].value << 32);
        }
    }
    check(!SYS(57,fd,0,0));
    return h;
}
