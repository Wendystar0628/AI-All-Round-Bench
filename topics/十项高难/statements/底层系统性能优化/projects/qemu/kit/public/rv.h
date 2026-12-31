#pragma once
/* RV64 Linux system call ABI, no libc needed. */
typedef unsigned long u64;
static inline long call(long nr, long a, long b, long c, long d, long e, long f) {
    register long n asm("a7") = nr;
    register long x asm("a0") = a, y asm("a1") = b, z asm("a2") = c;
    register long u asm("a3") = d, v asm("a4") = e, w asm("a5") = f;
    /* Linux may discard vector state on syscall entry. */
    asm volatile("ecall" : "+r"(x) : "r"(n), "r"(y), "r"(z), "r"(u),
                 "r"(v), "r"(w) : "memory"
#ifdef __riscv_vector
                 , "v0", "v1", "v2", "v3", "v4", "v5", "v6", "v7",
                 "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15",
                 "v16", "v17", "v18", "v19", "v20", "v21", "v22", "v23",
                 "v24", "v25", "v26", "v27", "v28", "v29", "v30", "v31"
#endif
                 );
    return x;
}
#define SYS(n, a, b, c) call(n, (long)(a), (long)(b), (long)(c), 0, 0, 0)

static __attribute__((noreturn)) void finish(int code) {
    SYS(94, code, 0, 0); /* exit_group */
    __builtin_unreachable();
}

static int transfer(int write, int fd, void *buf, int size) {
    int done = 0;
    while (done < size) {
        long n = SYS(write ? 64 : 63, fd, (char *)buf + done, size - done);
        if (n == -4) continue; /* EINTR */
        if (n <= 0) return !n && !done ? 0 : -1;
        done += n;
    }
    return 1;
}
