#ifdef M1
enum { NV = 1 << 22 };
static u32 dist[NV], queue[NV], level[NV];
static void breadth_first(const u32 *row, u32 start) {
    const u32 *edges = row + NV + 1;
    memset(dist, 0xff, sizeof(dist));
    memset(level, 0, sizeof(level));
    u32 n = 0;
    for (u32 i = 0; i < 16; i++) {
        u32 v = (start + (VARIANT | 1u) * i) % NV;
        dist[v] = 0;
        queue[n++] = v;
    }
    u32 depth = 0;
    for (u32 i = 0; i < n; i++) {
        u32 v = queue[i];
        depth = dist[v];
        level[depth]++;
        for (u32 j = row[v]; j < row[v+1]; j++) {
            u32 next = edges[j];
            if (dist[next] == UINT32_MAX) {
                dist[next] = depth + 1;
                queue[n++] = next;
            }
        }
    }
    CHECK(n == NV);
    PUT(dist);
    PUT(depth);
    emit(level, (depth + 1) * sizeof(u32));
}
static void workload(void) {
    const u32 *rows = input("/data", (9 * NV + 1) * sizeof(u32));
    const u32 *edges = rows + NV + 1;
    breadth_first(rows, seed);
    /* A sparse frontier induced by previous distances is revisited through
       four different traversals. Its aggregate seeds the second dense search. */
    u32 next = seed;
    for (u32 pass = 0; pass < 4; ++pass) {
        u64 checksum = 0;
        for (u32 j = 0; j < NV/16; ++j) {
            u32 rank = (j * (2*pass + 1) + pass) % (NV/16);
            u32 v = (rank*(VARIANT | 1u) + seed) % NV;
            for (u32 k = rows[v]; k < rows[v+1]; ++k)
                checksum += (u64)(dist[edges[k]] + dist[v]) * (j + 1);
        }
        PUT(checksum);
        next ^= mix((u32)checksum + pass);
    }
    breadth_first(rows, next);
}
#elif defined(M2)
#include <signal.h>
#include <setjmp.h>
enum { PAGE = 4096, PAGES = 384 * 256, TOTAL = PAGE * PAGES };
static sigjmp_buf recovery;
static volatile sig_atomic_t armed;
static void *volatile expected, *volatile alternate;
static void handle(int signo, siginfo_t *info, void *ucontext) {
    if (!armed || signo != SIGSEGV || info->si_code != SEGV_ACCERR ||
        (info->si_addr != expected && info->si_addr != alternate)) _exit(2);
    armed = 0;
    siglongjmp(recovery, 1);
}
static void fault(unsigned char *address, int store, unsigned char *bad) {
    expected = address;
    alternate = bad;
    if (sigsetjmp(recovery, 1) == 0) {
        armed = 1;
        if (store) asm volatile("sd zero, 0(%0)" :: "r"(address) : "memory");
        else asm volatile("ld zero, 0(%0)" :: "r"(address) : "memory");
        _exit(3);
    }
    CHECK(!armed);
    u32 code = SIGSEGV | (SEGV_ACCERR << 8) | (store << 16);
    PUT(code);
}
static void workload(void) {
    CHECK(sysconf(_SC_PAGESIZE) == PAGE);
    struct sigaction sa = {.sa_sigaction=handle,.sa_flags=SA_SIGINFO};
    CHECK(!sigemptyset(&sa.sa_mask) && !sigaction(SIGSEGV, &sa, NULL));
    int fd = memfd_create("pages", MFD_CLOEXEC);
    CHECK(fd >= 0 && !ftruncate(fd, TOTAL + PAGE));
    int rw = PROT_READ | PROT_WRITE;
    unsigned char *p = mmap(NULL, TOTAL, rw, MAP_SHARED, fd, 0);
    unsigned char *q = mmap(NULL, TOTAL, rw, MAP_SHARED, fd, 0);
    unsigned char *spare = mmap(NULL, PAGE, rw, MAP_SHARED, fd, TOTAL);
    CHECK(p != MAP_FAILED && q != MAP_FAILED && spare != MAP_FAILED);
    /* 3*2^15 pages. A stride coprime to 6 visits every page exactly once. */
    for (u32 pass = 0; pass < 2; ++pass) {
    u32 salt = seed ^ (pass * 0xa571b2d3u);
    u32 pos = salt % PAGES, step = 6 * ((VARIANT + pass * 19u) % (PAGES/6)) + 1;
    for (u32 i = 0; i < PAGES; i++, pos = (pos + step) % PAGES) {
        u32 offset = pos * PAGE;
        u64 value = ((u64)mix(pos ^ salt) << 32) | mix(i + salt);
        unsigned end = pos + 1 == PAGES ? 8 : 1 + (i & 7);
        unsigned char *a = p + offset + PAGE - end;
        unsigned char *b = q + offset + PAGE - end;
        u64 loaded;
        asm volatile("sd %1, 0(%0)" :: "r"(a), "r"(value) : "memory");
        asm volatile("ld %0, 0(%1)" : "=r"(loaded) : "r"(b) : "memory");
        PUT(loaded);
        if ((i & 31) == 0) {
            u32 first = (pos == PAGES-1 ? pos-1 : pos) * PAGE;
            unsigned char *page = q + first;
            unsigned char *second = page + PAGE;
            unsigned char *edge = second - 7;
            unsigned char *original = p + first + PAGE - 7;
            asm volatile("sd %1, 0(%0)" :: "r"(original), "r"(value) : "memory");
            asm volatile("ld %0, 0(%1)" : "=r"(loaded) : "r"(edge) : "memory");
            CHECK(loaded == value);
            int store = (i >> 5) & 1;
            CHECK(!mprotect(page, PAGE, store ? PROT_READ : PROT_NONE));
            fault(page + PAGE - 8, store, page + PAGE - 8);
            CHECK(!mprotect(page, PAGE, rw));
            CHECK(!mprotect(second, PAGE, PROT_NONE));
            fault(edge, 0, second);
            *spare = (value >> 56) ^ 0xff;
            CHECK(mmap(second, PAGE, rw, MAP_SHARED | MAP_FIXED, fd, TOTAL) == second);
            asm volatile("ld %0, 0(%1)" : "=r"(loaded) : "r"(edge) : "memory");
            CHECK(loaded == (value ^ (0xffull << 56)));
            PUT(loaded);
            asm volatile("ld %0, 0(%1)" : "=r"(loaded) : "r"(original) : "memory");
            CHECK(loaded == value);
            PUT(loaded);
            CHECK(mmap(second, PAGE, rw, MAP_SHARED | MAP_FIXED, fd, first + PAGE) == second);
            asm volatile("ld %0, 0(%1)" : "=r"(loaded) : "r"(edge) : "memory");
            CHECK(loaded == value);
            PUT(loaded);
        }
    }
    }
    CHECK(!munmap(p, TOTAL) && !munmap(q, TOTAL) && !munmap(spare, PAGE) && !close(fd));
}
#endif
