#if defined(G1) || defined(G2)
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

static void run_app(char *const argv[]) {
    pid_t child = fork();
    CHECK(child >= 0);
    if (child == 0) {
        int fd = open("result", O_CREAT | O_TRUNC | O_WRONLY, 0600);
        if (fd < 0 || dup2(fd, 1) < 0) _exit(125);
        close(fd);
        char *env[] = {"PATH=/usr/bin:/bin", "LC_ALL=C", "TMPDIR=/tmp",
                       "SOURCE_DATE_EPOCH=1700000000", "PYTHONHASHSEED=1347", NULL};
        execve(argv[0], argv, env);
        _exit(126);
    }
    int status;
    CHECK(waitpid(child, &status, 0) == child && WIFEXITED(status) && !WEXITSTATUS(status));
}

static void read_exact(const char *name, void *dst, size_t size) {
    FILE *file = fopen(name, "rb");
    CHECK(file && fread(dst, 1, size, file) == size);
    CHECK(fgetc(file) == EOF && feof(file) && !ferror(file));
    CHECK(!fclose(file));
}
#endif

#ifdef G1
#include <elf.h>

// Only hash executable sections. Ignore incidental object metadata and paths.
static void verify_code(const char *name) {
    FILE *file = fopen(name, "rb");
    Elf64_Ehdr header;
    CHECK(file && fread(&header, sizeof header, 1, file) == 1);
    CHECK(!memcmp(header.e_ident, ELFMAG, SELFMAG) && header.e_machine == EM_RISCV);
    CHECK(header.e_shentsize == sizeof(Elf64_Shdr) && header.e_shnum < 256);
    unsigned found = 0;
    for (unsigned i = 0; i < header.e_shnum; ++i) {
        Elf64_Shdr section;
        CHECK(!fseek(file, header.e_shoff + i * sizeof section, SEEK_SET));
        CHECK(fread(&section, sizeof section, 1, file) == 1);
        if (!(section.sh_flags & SHF_EXECINSTR) || !section.sh_size) continue;
        unsigned char data[65536];
        CHECK(section.sh_size <= sizeof data && section.sh_type == SHT_PROGBITS);
        CHECK(!fseek(file, section.sh_offset, SEEK_SET));
        CHECK(fread(data, 1, section.sh_size, file) == section.sh_size);
        emit(&section.sh_size, sizeof section.sh_size);
        emit(data, section.sh_size);
        found++;
    }
    uint64_t end = 0;
    CHECK(found && !fclose(file));
    emit(&end, sizeof end);
}

// Compute the expected equalized row sums independently in the disk driver.
static void check_pixels(const uint64_t *rows) {
    uint32_t x;
    read_exact("/salt", &x, sizeof x);
    for (unsigned i = 0; i < 32; ++i) x = x * 257 + nonce[i];
    unsigned char a[65538], b[65536];
    for (unsigned i = 1; i <= 65536; ++i) {
        x = 1664525 * x + 1013904223;
        a[i] = x >> 24;
    }
    a[0] = a[65536];
    a[65537] = a[1];
    unsigned counts[256] = {0}, levels[256];
    for (unsigned i = 0; i < 65536; ++i) {
        b[i] = (a[i] + a[i+1] * 2 + a[i+2] + 2) / 4;
        ++counts[b[i]];
    }
    unsigned remaining = 65536;
    for (int i = 255; i >= 0; --i) {
        levels[i] = (remaining * 255 + 32768) >> 16;
        remaining -= counts[i];
    }
    for (unsigned j = 0; j < 64; ++j) {
        uint64_t s = 0;
        for (unsigned i = j*1024; i < (j+1)*1024; ++i) s += (i+1) * levels[b[i]];
        CHECK(rows[j] == s);
    }
}

static void workload(void) {
    char cc[] = "/usr/bin/riscv64-linux-gnu-gcc-15";
    char *compile[] = {cc, "-O1", "-frandom-seed=ledger", "-c", "/src/pixels.i",
                       "/src/filter.i", "/src/cdf.i", "/src/equalize.i", "/src/driver.i", NULL};
    char *link[] = {cc, "-Wl,--build-id=none", "-o", "transform",
                    "pixels.o", "filter.o", "cdf.o", "equalize.o", "driver.o", NULL};
    char *execute[] = {"./transform", (char *)nonce, NULL};
    run_app(compile);
    for (int i = 4; link[i]; ++i) verify_code(link[i]);
    run_app(link);
    verify_code("transform");
    run_app(execute);
    uint64_t rows[64];
    read_exact("result", rows, sizeof rows);
    check_pixels(rows);
    emit(rows, sizeof rows);
}
#endif

#ifdef G2
static void workload(void) {
    char *argv[] = {"/usr/bin/python3.14", "-B", "-S", "/ledger.py", (char *)nonce, NULL};
    run_app(argv);
    FILE *file = fopen("result", "rb");
    unsigned char data[65536];
    CHECK(file);
    size_t size = fread(data, 1, sizeof data, file);
    CHECK(size >= 28 && size < sizeof data && feof(file) && !ferror(file));
    CHECK(!fclose(file));
    emit(data, size);
}
#endif
