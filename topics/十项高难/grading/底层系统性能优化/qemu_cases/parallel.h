#include <stdatomic.h>
static pthread_barrier_t stage;
static void barrier(void) {
    int rc = pthread_barrier_wait(&stage);
    CHECK(!rc || rc == PTHREAD_BARRIER_SERIAL_THREAD);
}

static void work(int lane);
static void *worker(void *arg) {
    int lane = (int)(uintptr_t)arg;
    cpu_set_t set;
    CPU_ZERO(&set);
    CPU_SET(lane, &set);
    CHECK(!pthread_setaffinity_np(pthread_self(), sizeof(set), &set));
    CHECK(sched_getcpu() == lane);
    barrier();
    work(lane);
    return NULL;
}

static void launch(void) {
    pthread_t threads[4];
    CHECK(!pthread_barrier_init(&stage, NULL, 4));
    for (int i = 0; i < 4; i++)
        CHECK(!pthread_create(threads + i, NULL, worker, (void *)(uintptr_t)i));
    for (int i = 0; i < 4; i++) CHECK(!pthread_join(threads[i], NULL));
    CHECK(!pthread_barrier_destroy(&stage));
}

#ifdef P1
enum { N = 1 << 20 };
static const u32 *entries;
static u32 vector[2][N], rows[4];
static void work(int lane) {
    for (int round = 0; round < 80; round++) {
        u32 *x = vector[round % 2], *y = vector[1 - round % 2];
        unsigned owner = round < 16 ? lane : round < 48 ? (lane + round) % 4 :
                         round < 64 ? 3 - lane : lane;
        for (u32 r = owner * (N / 4); r < (owner + 1) * (N / 4); r++) {
            u32 sum = 0;
            for (int j = 0; j < 8; j++) {
                u32 value = entries[8 * r + j];
                sum += (1 + (value >> 20)) * x[(value ^ seed) & (N-1)];
            }
            y[r] = sum;
            rows[lane]++;
        }
        barrier();
        if (lane == round % 4) emit(y, N * sizeof(*y));
        barrier();
    }
}
static void workload(void) {
    entries = input("/data", N * 8 * sizeof(u32));
    for (u32 i = 0; i < N; i++) vector[0][i] = mix(i + seed);
    launch();
    for (int i = 0; i < 4; i++) CHECK(rows[i] == 80 * N / 4);
}
#elif defined(P2)
enum { N = QUICK ? 1 << 15 : 1 << 20, CAPACITY = 64, PHASES = 20 };
typedef struct {
    u32 base;
    u32 items[64];
} Batch;
static struct {
    pthread_mutex_t lock;
    pthread_cond_t nonempty, space;
    Batch slot[CAPACITY];
    unsigned head, count;
} queue = {.lock=PTHREAD_MUTEX_INITIALIZER, .nonempty=PTHREAD_COND_INITIALIZER,
           .space=PTHREAD_COND_INITIALIZER};
static _Atomic u32 published[N / 8], seen[N], ticket;
static u32 answers[N];
static volatile u32 *mapped, *aliases;
static int shared_fd;
static void transfer(int lane, unsigned phase, u32 token) {
    static const int batch[4] = {8,32,64,32}, depth[4] = {4,64,8,64};
    const int BATCH = batch[phase % 4], slots = depth[phase % 4];
    for (unsigned j = 0; j < N / BATCH / 2; j++) {
        Batch b = {0};
        if ((lane + phase) % 4 < 2) {
            u32 id = atomic_fetch_add_explicit(&ticket, 1, memory_order_relaxed);
            CHECK(id < N / BATCH);
            b.base = id * BATCH;
            for (int i = 0; i < BATCH; i++) b.items[i] = mix((b.base + i) ^ token);
            atomic_store_explicit(&published[id], phase + 1, memory_order_release);
            CHECK(!pthread_mutex_lock(&queue.lock));
            while (queue.count == slots)
                CHECK(!pthread_cond_wait(&queue.space, &queue.lock));
            queue.slot[(queue.head + queue.count++) % CAPACITY] = b;
            CHECK(!pthread_cond_signal(&queue.nonempty));
            CHECK(!pthread_mutex_unlock(&queue.lock));
        } else {
            CHECK(!pthread_mutex_lock(&queue.lock));
            while (!queue.count) CHECK(!pthread_cond_wait(&queue.nonempty, &queue.lock));
            b = queue.slot[queue.head];
            queue.head = (queue.head + 1) % CAPACITY;
            queue.count--;
            CHECK(!pthread_cond_signal(&queue.space));
            CHECK(!pthread_mutex_unlock(&queue.lock));
            CHECK(b.base <= N - BATCH && b.base % BATCH == 0);
            CHECK(atomic_load_explicit(&published[b.base/BATCH], memory_order_acquire) == phase + 1);
            for (int i = 0; i < BATCH; i++) {
                u32 x = b.base + i;
                CHECK(atomic_exchange(&seen[x], phase + 1) == phase);
                CHECK(b.items[i] == mix(x ^ token));
                answers[x] = mix(b.items[i] + x + VARIANT);
            }
        }
    }
}
static void work(int lane) {
    for (unsigned phase = 0; phase < PHASES; ++phase) {
        u32 token = mapped[0];
        CHECK(token == mix(seed + phase));
        transfer(lane, phase, token);
        barrier();
        unsigned owner = (phase + 1) % 4;
        if (lane == owner) {
            static const int batch[4] = {8,32,64,32};
            CHECK(!queue.count && ticket == N / batch[phase % 4]);
            ticket = 0;
            u64 sum = 0;
            for (u32 i = 0; i < N; i++) {
                CHECK(seen[i] == phase + 1);
                sum += answers[i];
            }
            emit(answers, sizeof(answers));
            PUT(sum);
            /* All readers stopped. Publish a different backing page at
               exactly the address that every worker touched last time. */
            unsigned next = (phase + 1) % 2;
            aliases[1024 * next] = mix(seed + phase + 1);
            CHECK(mmap((void *)mapped, 4096, PROT_READ, MAP_FIXED | MAP_SHARED,
                       shared_fd, 4096 * next) == (void *)mapped);
        }
        barrier();
        CHECK(mapped[0] == mix(seed + phase + 1) &&
              aliases[1024 * (phase % 2)] == token);
        barrier();
    }
}
static void workload(void) {
    shared_fd = memfd_create("exchange", MFD_CLOEXEC);
    CHECK(shared_fd >= 0 && !ftruncate(shared_fd, 8192));
    aliases = mmap(NULL, 8192, PROT_READ | PROT_WRITE, MAP_SHARED, shared_fd, 0);
    mapped = mmap(NULL, 4096, PROT_READ, MAP_SHARED, shared_fd, 0);
    CHECK(aliases != MAP_FAILED && mapped != MAP_FAILED);
    aliases[0] = mix(seed);
    launch();
    CHECK(!munmap((void *)mapped, 4096) && !munmap((void *)aliases, 8192) && !close(shared_fd));
}
#elif defined(STRESS)
#include "stress.h"
enum { WORDS = QUICK ? 1 << 18 : 1 << 24 };
static u32 data[WORDS];
static u64 sums[4];
static void work(int lane) {
    u64 subtotal = 0;
    for (u32 j = lane; j < WORDS; j += 4) {
        u32 idx = (j * (seed | 1u) + VARIANT) % WORDS;
        subtotal += (u64)data[idx] * (j + 1);
    }
    sums[lane] = subtotal;
}
static void workload(void) {
    for (int i = 0; i < 8; i++) {
        int status;
        pid_t pid = fork();
        CHECK(pid >= 0);
        if (!pid) _exit((seed >> (i * 4)) & 15);
        CHECK(waitpid(pid, &status, 0) == pid && WIFEXITED(status));
        u32 code = WEXITSTATUS(status);
        PUT(code);
    }
    for (u32 i = 0; i < WORDS; i++) data[i] = mix(i + seed);
    launch();
    PUT(sums);
    execute_code();
}
#endif
