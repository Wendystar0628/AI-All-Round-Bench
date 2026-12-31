/* One 16-byte basic block per function per page, 256 functions per slab.
   JAL +4084 starts the next block on the next page. No executor during writes. */
enum { BLOCKS = 17, SLAB = BLOCKS * 4096, NF = 8192 };
typedef u64 (*code_fn)(u64);
static unsigned char *images[8];
static u32 challenges[8];

static unsigned char *address(unsigned char *base, u32 id) {
    return base + (id / 256) * SLAB + (id % 256) * 16;
}

static void generate(unsigned char *rw, u32 id, u32 change) {
    u32 k = mix(seed ^ id ^ VARIANT ^ change);
    for (int b = 0; b < BLOCKS; b++) {
        u32 *code = (u32 *)(address(rw, id) + b * 4096);
        k = k * 1664525u + 1013904223u;
        code[0] = ((k & 1023) << 20) | 0x50513;                /* addi a0,a0,imm */
        code[1] = ((k & 0x3ff0000) << 4) | 0x54513;           /* xori a0,a0,imm */
        code[2] = 0x00151513;                                  /* slli a0,a0,1  */
        code[3] = b == BLOCKS - 1 ? 0x00008067 : 0x7f50006f;  /* ret / jal zero,+4084 */
    }
}

static void seal(unsigned char *rx, unsigned char *rw, size_t size) {
    CHECK(!mprotect(rw, size, PROT_READ));
    CHECK(!mprotect(rx, size, PROT_READ | PROT_EXEC));
    CHECK(!syscall(SYS_riscv_flush_icache, rx, rx + size, 0));
}

static u64 invoke(unsigned gen, u32 id) {
    code_fn f = (code_fn)address(images[gen], id);
    return f(((u64)challenges[gen] << 32) | id);
}

static void execute_code(void) {
    size_t size = NF / 256 * SLAB;
    int fd = memfd_create("functions", MFD_CLOEXEC);
    CHECK(fd >= 0 && !ftruncate(fd, size));
#ifdef DIAGNOSTIC_BASE
    void *hint = (void *)(DIAGNOSTIC_BASE + ((u64)turn - 1) * 0x1000000);
    unsigned char *rx = mmap(hint, size, PROT_NONE, MAP_SHARED | MAP_FIXED_NOREPLACE, fd, 0);
    CHECK(rx == hint);
#else
    unsigned char *rx = mmap(NULL, size, PROT_NONE, MAP_SHARED, fd, 0);
#endif
    unsigned char *rw = mmap(NULL, size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
    CHECK(rx != MAP_FAILED && rw != MAP_FAILED && !close(fd));
    unsigned current = turn - 1;
    images[current] = rx;
    challenges[current] = seed;
    for (u32 i = 0; i < NF; i++) generate(rw, i, 0);
    seal(rx, rw, size);
    u64 *values = malloc(NF * sizeof(*values));
    CHECK(values);
    for (u32 i = 0; i < NF; i++) {
        u32 id = (i * ((seed >> 8) | 1u) + seed) % NF;
        values[id] = invoke(current, id);
    }
    emit(values, NF * sizeof(*values));
    CHECK(!mprotect(rx, size, PROT_NONE));
    CHECK(!mprotect(rw, size, PROT_READ | PROT_WRITE));
    for (u32 i = seed % 4; i < NF; i += 4) generate(rw, i, 0xa571b2d3);
    seal(rx, rw, size);
    for (u32 i = seed % 4; i < NF; i += 4) values[i] = invoke(current, i);
    emit(values, NF * sizeof(*values));
    CHECK(!munmap(rw, size));
    free(values);
}
