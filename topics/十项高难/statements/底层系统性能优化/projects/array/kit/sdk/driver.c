/* Wire format for x86-64 Linux. Each command and reply starts with a Frame.
 * fd 0 is a full duplex AF_UNIX stream. The host owns the operation, token,
 * sizes, storage and timing. Never transmit a pointer or the caller's state. */
#include "array.h"
#include <errno.h>
#include <pthread.h>
#include <stdlib.h>
#include <sys/socket.h>
#include <unistd.h>

enum {
    DONE, ENCODE, OPEN, READ, GATHER, COMMIT, CLOSE,
    SOURCE = 11, SIZE, LOAD, STORE, RESIZE, EMIT
};
typedef struct {
    uint32_t op, count;
    uint64_t offset, token;
} Frame;

_Static_assert(sizeof(Frame) == 24 && sizeof(ar_spec) == 56 &&
               sizeof(ar_budget) == 40 && sizeof(ar_box) == 96, "array ABI");
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static uint64_t token;

static void send_bytes(const void *src, size_t len) {
    const uint8_t *p = src;
    while (len) {
        ssize_t n = send(STDIN_FILENO, p, len, MSG_NOSIGNAL);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) _exit(121);
        p += n;
        len -= (size_t)n;
    }
}

static void receive(void *dst, size_t len) {
    uint8_t *p = dst;
    while (len) {
        ssize_t n = recv(STDIN_FILENO, p, len, 0);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) _exit(122);
        p += n;
        len -= (size_t)n;
    }
}

static void acknowledge(void) {
    uint8_t ok;
    receive(&ok, 1);
    if (ok != 0) _exit(123);
}

static int transfer(uint32_t op, uint64_t offset, uint32_t bytes,
                    const void *src, void *dst) {
    pthread_mutex_lock(&lock);
    if (!token) _exit(124);
    Frame f = {op, bytes, offset, token};
    send_bytes(&f, sizeof(f));
    switch (op) {
        case STORE:
        case EMIT:
            send_bytes(src, bytes);
            acknowledge();
            break;
        case SOURCE:
        case LOAD:
            receive(dst, bytes);
            break;
        case SIZE:
            receive(dst, sizeof(uint64_t));
            break;
        case RESIZE:
            acknowledge();
            break;
    }
    pthread_mutex_unlock(&lock);
    return 0;
}

int ar_source_read(uint64_t offset, void *dst, uint32_t bytes) {
    return transfer(SOURCE, offset, bytes, NULL, dst);
}
int ar_size(uint64_t *bytes_out) {
    return transfer(SIZE, 0, 0, NULL, bytes_out);
}
int ar_load(uint64_t offset, void *dst, uint32_t bytes) {
    return transfer(LOAD, offset, bytes, NULL, dst);
}
int ar_store(uint64_t offset, const void *src, uint32_t bytes) {
    return transfer(STORE, offset, bytes, src, NULL);
}
int ar_resize(uint64_t bytes) {
    return transfer(RESIZE, bytes, 0, NULL, NULL);
}
int ar_emit(const void *src, uint32_t bytes) {
    return transfer(EMIT, 0, bytes, src, NULL);
}

static int gather(void *state, const ar_budget *budget, uint32_t count) {
    if (!count || count > AR_MAX_POINTS) _exit(125);
    size_t bytes = count * sizeof(uint64_t);
    uint64_t *indices = malloc(bytes);
    if (!indices) _exit(126);
    receive(indices, bytes);
    int rc = ar_gather(state, budget, count, indices);
    free(indices);
    return rc;
}

static int commit(void *state, const ar_budget *budget, uint32_t count) {
    if (!count || count > AR_MAX_PATCHES) _exit(125);
    ar_patch patches[AR_MAX_PATCHES];
    size_t total = 0;
    for (uint32_t i = 0; i < count; ++i) {
        receive(&patches[i].box, sizeof(ar_box));
        receive(&patches[i].bytes, sizeof(uint64_t));
        if (!patches[i].bytes || patches[i].bytes > AR_MAX_TRANSFER - total) _exit(125);
        total += patches[i].bytes;
    }
    uint8_t *buffer = malloc(total);
    if (!buffer) _exit(126);
    receive(buffer, total);
    size_t at = 0;
    for (uint32_t i = 0; i < count; ++i) {
        patches[i].data = buffer + at;
        at += patches[i].bytes;
    }
    int rc = ar_commit(state, budget, count, patches);
    free(buffer);
    return rc;
}

int main(void) {
    void *state = NULL;
    int opened = 0;
    for (;;) {
        Frame cmd;
        receive(&cmd, sizeof(cmd));
        if (!cmd.token || (!opened && cmd.op != ENCODE && cmd.op != OPEN) ||
            (opened && (cmd.op < READ || cmd.op > CLOSE))) return 125;

        ar_spec spec = {0};
        ar_budget budget;
        ar_box box;
        if (cmd.op == ENCODE) receive(&spec, sizeof(spec));
        if (cmd.op != OPEN && cmd.op != CLOSE) receive(&budget, sizeof(budget));
        if (cmd.op == READ) receive(&box, sizeof(box));

        pthread_mutex_lock(&lock);
        token = cmd.token;
        pthread_mutex_unlock(&lock);
        int rc;
        switch (cmd.op) {
            case ENCODE: rc = ar_encode(&spec, &budget); break;
            case OPEN:   rc = ar_open(&spec, &state); opened = 1; break;
            case READ:   rc = ar_read(state, &budget, &box); break;
            case GATHER: rc = gather(state, &budget, cmd.count); break;
            case COMMIT: rc = commit(state, &budget, cmd.count); break;
            case CLOSE:  rc = ar_close(state); break;
            default:     return 125;
        }

        pthread_mutex_lock(&lock);
        token = 0;
        Frame done = {DONE, (uint32_t)rc, 0, cmd.token};
        send_bytes(&done, sizeof(done));
        if (!rc && cmd.op == OPEN) send_bytes(&spec, sizeof(spec));
        acknowledge();
        pthread_mutex_unlock(&lock);
        if (rc) return 1;
        if (cmd.op == ENCODE || cmd.op == CLOSE) return 0;
    }
}
