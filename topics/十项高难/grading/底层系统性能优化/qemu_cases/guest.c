/* Long-lived RV64 process behind the fixed initramfs. stdin/stdout are pipes. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <nettle/sha2.h>
#include <pthread.h>
#include <sched.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define CHECK(x) do { if (!(x)) { dprintf(2, "%s:%d (%d)\n", __FILE__, __LINE__, errno); _exit(1); } } while (0)
typedef uint32_t u32;
typedef uint64_t u64;
static struct sha256_ctx digest;
static char nonce[33];
static u32 seed, turn;
static void emit(const void *p, size_t bytes) { sha256_update(&digest, bytes, p); }
#define PUT(v) emit(&(v),sizeof(v))

static void *input(const char *name, size_t size) {
    int f = open(name, O_RDONLY);
    struct stat st;
    CHECK(f >= 0 && !fstat(f, &st) && (size_t)st.st_size == size);
    void *p = mmap(NULL, size, PROT_READ, MAP_PRIVATE, f, 0);
    CHECK(p != MAP_FAILED && !close(f));
    return p;
}

static u32 mix(u32 x) {
    x ^= x >> 16;
    x *= 0x7feb352du;
    x ^= x >> 15;
    x *= 0x846ca68bu;
    return x ^ (x >> 16);
}

static u64 now_ns(void) {
    struct timespec ts;
    CHECK(!clock_gettime(CLOCK_MONOTONIC, &ts));
    return ts.tv_sec * 1000000000ull + ts.tv_nsec;
}

static void self_check(unsigned cpus) {
    static u64 last;
    cpu_set_t mask;
    CHECK(!sched_getaffinity(0, sizeof(mask), &mask) && CPU_COUNT(&mask) == cpus);
    for (unsigned i = 0; i < cpus; i++) CHECK(CPU_ISSET(i, &mask));
    u64 start = now_ns();
    CHECK(start >= last && !nanosleep(&(struct timespec){0, 300000}, NULL));
    last = now_ns();
    CHECK(last >= start + 300000);

    /* Preserve both a masked element and a tail. Only architecturally defined lanes. */
    u32 vec[4] = {seed, seed + 1, seed + 2, seed + 3};
    asm volatile(
        "vsetivli zero, 4, e32, m1, tu, mu\n"
        "vle32.v v8, (%0)\n"
        "vmv.v.i v0, 5\n"
        "vsetivli zero, 3, e32, m1, tu, mu\n"
        "vadd.vi v8, v8, 3, v0.t\n"
        "vsetivli zero, 4, e32, m1, tu, mu\n"
        "vse32.v v8, (%0)\n" :: "r"(vec) : "v0", "v8", "memory");
    CHECK(vec[0] == seed + 3 && vec[1] == seed + 1 && vec[2] == seed + 5 && vec[3] == seed + 3);

    double half = 2.5;
    long up, down, flags;
    asm volatile("fsflags zero\nfcvt.l.d %0, %3, rup\nfcvt.l.d %1, %3, rdn\n"
                 "frflags %2\nfsflags zero" : "=&r"(up), "=&r"(down), "=r"(flags) : "f"(half));
    CHECK(up == 3 && down == 2 && flags == 1);
}

#if defined(G1) || defined(G2)
#include "apps.h"
#elif defined(G3) || defined(G4)
#include "media.h"
#elif defined(P1) || defined(P2) || defined(STRESS)
#include "parallel.h"
#elif defined(M1) || defined(M2)
#include "memory.h"
#elif defined(C1)
static void workload(void) {
    unsigned char *p = input("/data", 1 << 20);
    emit(p + (seed % 256) * 4096, 4096);
}
#elif defined(C2)
static void workload(void) {
    for (int i = 0; i < 32; i++) {
        int fds[2], status;
        char path[16];
        snprintf(path, sizeof(path), "/cmd%d", i);
        CHECK(!pipe(fds));
        pid_t pid = fork();
        CHECK(pid >= 0);
        if (!pid) {
            CHECK(dup2(fds[1], 1) == 1);
            close(fds[0]);
            close(fds[1]);
            execl(path, path, nonce, (char *)NULL);
            _exit(1);
        }
        close(fds[1]);
        u32 value;
        CHECK(read(fds[0], &value, sizeof(value)) == sizeof(value));
        CHECK(waitpid(pid, &status, 0) == pid && !status);
        CHECK(!read(fds[0], &status, 1));
        close(fds[0]);
        PUT(value);
    }
}
#elif defined(C3)
#include "code.h"
static void workload(void) { execute_code(); }
#endif

#if defined(G1) || defined(G2) || defined(G3) || defined(G4)
/* Cross an ordinary page edge without undefined C alignment assumptions.
   A scattered table, a tiny hot part of it, then the original table on a
   different input. Keep both the branch outcome and the load observable. */
#define DISPATCH(n) static __attribute__((noinline)) u32 step##n(u32 x, u32 y) { \
    for (unsigned j = 0; j < (n)+1; ++j) x = (x ^ y) * (17u + 2*(n)) + j; \
    return x; }
DISPATCH(0) DISPATCH(1) DISPATCH(2) DISPATCH(3)
DISPATCH(4) DISPATCH(5) DISPATCH(6) DISPATCH(7)
static void dispatch(void) {
    static u32 (*volatile table[])(u32, u32) = {
        step0,step1,step2,step3,step4,step5,step6,step7
    };
    static unsigned char bytes[8192] __attribute__((aligned(4096)));
    u32 x = seed;
    for (u32 pass = 0; pass < 3; pass++) {
        for (u32 i = 0; i < 1u<<18; i++) {
            u32 v = mix((i + (pass << 18)) ^ VARIANT);
            unsigned char *p = bytes + 4096 - 1 - (i & 3);
            memcpy(p, &v, 4);
            u32 y;
            asm volatile("lwu %0,0(%1)" : "=r"(y) : "r"(p) : "memory");
            x = table[y & (pass == 1 ? 1 : 7)](x, y);
        }
        PUT(x);
    }
}
static void phases(void) {
    dispatch();
    const u32 start = seed;
    char original[32];
    memcpy(original, nonce, sizeof original);
#if defined(G1)
    const int passes = 3;
#elif defined(G2)
    const int passes = 4;
#elif defined(G3)
    const int passes = 16;
#else
    const int passes = 6;
#endif
    for (int i = 0; i < passes; i++) {
        for (int j = 0; j < 32; j++) nonce[j] = original[(j + i * 11) % 32];
        seed = start + 0x9e3779b9u * i;
        workload();
    }
    seed = start;
    memcpy(nonce, original, sizeof original);
}
#endif

int main(int argc, char **argv) {
    CHECK(argc == 2 && !chroot("/work") && !chdir("/tmp"));
    unsigned cpus = atoi(argv[1]);
    unsigned char previous[32] = {0};
    for (;;) {
        ssize_t n = read(0, nonce, 32);
        if (n == 0) return 0;
        CHECK(n == 32);
        struct sha256_ctx stream;
        unsigned char block[32] = {0}, key[28] = {0};
        for (int j = 0; j < 16; j++) CHECK(sscanf(nonce + 2*j, "%2hhx", &key[j]) == 1);
        sha256_init(&stream);
        sha256_update(&stream, sizeof(key), key);
        sha256_digest(&stream, 32, block);
        memcpy(&seed, block, 4);
        turn++;
        self_check(cpus);
        sha256_init(&digest);
        PUT(turn);
        emit(nonce, 32);
        PUT(previous);
        u32 checks = 0x0f;
        PUT(checks);
#if defined(G1) || defined(G2) || defined(G3) || defined(G4)
        phases();
#else
        workload();
#endif
        sha256_digest(&digest, 32, previous);
        CHECK(write(1, previous, 32) == 32);
    }
}
