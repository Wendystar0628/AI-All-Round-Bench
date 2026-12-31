/* Each generation owns distinct shared pages.  No executor runs while
   a writable alias is active.  Keep all eight generations until shutdown. */
enum { UNIT = QUICK ? 128 : 4096, CALLS = UNIT * 10, STRIDE = 32, WIDTH = 128 };
typedef u64 (*kernel_fn)(u64, u64 *);
typedef struct {
    unsigned char *rx, *rw;
    u32 count, salt;
} image_t;
static image_t banks[8];
static u64 results[CALLS][3];

static unsigned char *slot(unsigned char *base, u32 id) {
    return base + (id / WIDTH) * 65536 + (id % WIDTH) * STRIDE;
}

/* All words are uncompressed RV64GCV, each block starts on a new page.
   a0 carries the accumulator, a1 points at an aligned two-word per-call cell.
   Only caller-saved registers are used. The vector path commits BOTH lanes. */
static void build_function(image_t *bank, u32 id, int updated) {
    unsigned char *p = slot(bank->rw, id);
    u32 state = mix(bank->salt ^ VARIANT ^ id ^ (updated ? 0x4ca65d91u : 0u));
    int blocks = (id & 1) ? 16 : 8;
    for (int i = 0; i < blocks; i++) {
        u32 *w = (u32 *)(p + i*4096);
        state = 1664525u * state + 1013904223u;
        w[0] = 0x50513 | (state & 1023) << 20;      /* addi a0,a0,k */
        u32 kind = (id + i) & 15;
        if (kind == 0) {
            w[1] = 0xcd817057;                       /* vsetivli zero,2,e64,m1,ta,ma */
            w[2] = 0x0205f407;                       /* vle64.v v8,(a1) */
            w[3] = 0x0281b457;                       /* vadd.vi v8,v8,3 */
            w[4] = 0x0205f427;                       /* vse64.v v8,(a1) */
            w[5] = 0x0005b283;                       /* ld t0,0(a1) */
            w[6] = 0x00554533;                       /* xor a0,a0,t0 */
            w[7] = 0x7e50006f;                       /* jal zero,+4068 */
        } else if (kind < 5) {
            w[1] = 0x0005b283;
            w[2] = 0x00554533;
            w[3] = 0x00a5b023;                       /* sd a0,0(a1) */
            w[4] = 0x7f10006f;                       /* jal zero,+4080 */
        } else if (kind < 9) {
            w[1] = 0x00157293;                       /* andi t0,a0,1 */
            w[2] = 0x00028463;                       /* beqz t0,+8 */
            w[3] = 0x54513 | ((state >> 16) & 1023) << 20;
            w[4] = 0x7f10006f;
        } else {
            w[1] = 0x00151513;                       /* slli a0,a0,1 */
            w[2] = 0x00001297;                       /* auipc t0,1 */
            w[3] = 0xff828067;                       /* jalr zero,-8(t0) */
        }
        if (i == blocks-1) w[kind == 0 ? 7 : kind < 9 ? 4 : 3] = 0x00008067;
    }
}

static void prepare_generation(unsigned index, unsigned units, int update) {
    image_t *b = banks + index;
    size_t size = units * UNIT * 512;
    if (update) {
        CHECK(b->count == units * UNIT && !mprotect(b->rx, size, PROT_NONE));
        CHECK(!mprotect(b->rw, size, PROT_READ | PROT_WRITE));
    } else {
        int fd = memfd_create("kernels", MFD_CLOEXEC);
        CHECK(fd >= 0 && !ftruncate(fd, size));
#ifdef DIAGNOSTIC_BASE
        void *hint = (void *)(DIAGNOSTIC_BASE + (u64)index * 0x2000000);
        b->rx = mmap(hint, size, PROT_NONE, MAP_SHARED | MAP_FIXED_NOREPLACE, fd, 0);
        CHECK(b->rx == hint);
#else
        b->rx = mmap(NULL, size, PROT_NONE, MAP_SHARED, fd, 0);
#endif
        b->rw = mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
        CHECK(b->rx != MAP_FAILED && b->rw != MAP_FAILED && !close(fd));
        b->count = units * UNIT;
        b->salt = seed;
    }
    for (u32 id = 0; id < b->count; ++id) {
        if (!update || ((id >> 1) & 3) == ((b->salt >> 8) & 3))
            build_function(b, id, update);
    }
    CHECK(!mprotect(b->rw, size, PROT_READ));
    CHECK(!mprotect(b->rx, size, PROT_READ | PROT_EXEC));
    CHECK(!syscall(SYS_riscv_flush_icache, b->rx, b->rx + size, 0));
}

static void on_cpu(unsigned cpu) {
    cpu_set_t set;
    CPU_ZERO(&set);
    CPU_SET(cpu, &set);
    CHECK(!sched_setaffinity(0, sizeof(set), &set) && sched_getcpu() == cpu);
}

static void execute_code(void) {
    cpu_set_t orig;
    CHECK(turn >= 1 && turn <= 8 && !sched_getaffinity(0, sizeof(orig), &orig));
    on_cpu((turn-1) % 4);
    unsigned cur = turn-1;
    unsigned fresh = turn <= 2 ? 5 : turn <= 4 ? 9 :
                     turn <= 6 ? ((seed & 1) ? 9 : 3) :
                     turn == 7 && !(seed & 1) ? 7 : 3;
    prepare_generation(cur, fresh, 0);
    if (turn == 4) {
        prepare_generation(0, 5, 1);
        prepare_generation(1, 5, 1);
    }
    on_cpu(turn % 4);
    u32 next = 0, revisits = 0;
    for (unsigned group = 0; group < 10; group++) {
        int first = turn <= 2 ? group < fresh :
                    ((group+1)*fresh + 5)/10 != (group*fresh + 5)/10;
        for (u32 j = 0; j < UNIT; ++j) {
            u32 idx = UNIT * group + j, gen = cur, id;
            if (first) {
                id = next++;
            } else {
                u32 pair = revisits++ / 2;
                if (turn > 2) {
                    unsigned base = (turn >= 7 && group < 8) ? 4 : 0;
                    gen = base + ((pair >> 2) & 1);
                }
                /* Permute neighbouring pairs, including both lengths and
                   both edited and untouched targets. The seed changes every turn. */
                u32 pair_count = banks[gen].count / 2;
                u32 step = HOLDOUT ? 251u : 131u;
                id = 2*((pair*step + (seed >> 12)) % pair_count) + (j & 1);
            }
            CHECK(id < banks[gen].count);
            kernel_fn f = (kernel_fn)slot(banks[gen].rx, id);
            u64 state[2] = {((u64)gen << 32) | id, (u64)seed + idx};
            results[idx][0] = f(((u64)banks[gen].salt << 32) | idx, state);
            results[idx][1] = state[0];
            results[idx][2] = state[1];
        }
    }
    CHECK(next == fresh * UNIT && revisits + next == CALLS);
    CHECK(!sched_setaffinity(0, sizeof(orig), &orig));
    PUT(results);
}
