/* Each ELF has its own loop bounds, constants and control flow. */
#include <stdint.h>
#include <unistd.h>
int main(int argc, char **args) {
    if (argc != 2) return 1;
    uint32_t x = PROGRAM + 1;
    for (int j = 0; j < 32; ++j) x = x * 257u + args[1][j];
    for (uint32_t i = 0; i < 3072 + 17 * PROGRAM; i++) {
        if ((x >> (PROGRAM % 16)) & 1)
            x = (x >> 3) ^ (x * (17u + PROGRAM * 2));
        else
            x = (x << 5) + (x ^ (0x89ab97u * PROGRAM + i));
    }
    return write(1, &x, sizeof(x)) != sizeof(x);
}
