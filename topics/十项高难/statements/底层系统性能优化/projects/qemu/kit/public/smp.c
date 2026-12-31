#include "common.h"

enum { TASKS = 256 };
struct queue { unsigned head; u64 result[TASKS]; };

static u64 run(unsigned round, const char *nonce, unsigned cpus) {
    u64 s = seed(round, nonce, cpus);
    struct queue *q = map_rw(sizeof *q, 1);
    for (unsigned i = 0; i < cpus; i++) {
        long pid = SYS(220, 17, 0, 0);
        check(pid >= 0);
        if (!pid) {
            u64 mask = 1UL << i;
            check(!SYS(122, 0, sizeof mask, &mask));
            for (;;) {
                unsigned k = __atomic_fetch_add(&q->head, 1, __ATOMIC_SEQ_CST);
                if (k >= TASKS) finish(0);
                u64 v = s + k;
                for (int j = 0; j < (1 << 18); j++)
                    v = v * 6364136223846793005UL + 1442695040888963407UL;
                q->result[k] = v;
            }
        }
    }
    for (unsigned i = 0; i < cpus; i++) reap(-1, 0);
    check(q->head == TASKS + cpus);
    u64 h = 0;
    for (unsigned i = 0; i < TASKS; i++) h = h * 17 + q->result[i];
    check(!SYS(215, q, sizeof *q, 0));
    return h;
}
