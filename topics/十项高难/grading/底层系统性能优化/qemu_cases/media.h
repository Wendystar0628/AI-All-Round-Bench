#ifdef G3
enum { D = 256, W = 640, H = 360, FRAME = W * H * 3 / 2 };
static double field[2][D][D];
static unsigned char pixels[2][FRAME];
static void plane(const unsigned char *src, const unsigned char *ref, unsigned char *dst,
                  int width, int height, int shift) {
    for (int y = 0; y < height; y += 2) {
        for (int x = 0; x < width; x += 2) {
            int at = y*width + x;
            int from = y*width + (x + shift) % width;
            int a = src[at] - ref[from];
            int b = src[at+1] - ref[from+1];
            int c = src[at+width] - ref[from+width];
            int d = src[at+width+1] - ref[from+width+1];
            int s = (a+b+c+d) / 8;
            int t = (a-b+c-d) / 8;
            int u = (a+b-c-d) / 8;
            int v = (a-b-c+d) / 8;
            int residual[4] = {s+t+u+v,s-t+u-v,s+t-u-v,s-t-u+v};
            for (int j = 0; j < 4; j++) {
                int i = (j/2) * width + j%2;
                int value = ref[from+i] + 2 * residual[j];
                dst[at+i] = value < 0 ? 0 : value > 255 ? 255 : value;
            }
        }
    }
}
static void workload(void) {
    for (u32 y = 0; y < D; y++)
        for (u32 x = 0; x < D; x++)
            field[0][y][x] = (double)mix((y * D + x) ^ seed) * 0x1p-32;
    for (int t = 0; t < 24; t++) {
        double (*in)[D] = field[t%2], (*out)[D] = field[1-t%2];
        for (int i = 0; i < D; i++)
            for (int j = 0; j < D; j++) {
                double a = in[(i+1)%D][j] + in[(i+D-1)%D][j];
                double b = in[i][(j+1)%D] + in[i][(j+D-1)%D];
                out[i][j] = 0.5 * in[i][j] + (a + b) * 0.125;
            }
    }
    PUT(field[0]);
    unsigned char *video = input("/data", 32 * FRAME);
    for (u32 i = 0; i < 32; i++) {
        int offset = 0;
        u32 shift = (seed >> (i % 24)) & 30;
        for (int component = 0; component < 3; component++) {
            int w = component ? W/2 : W, h = component ? H/2 : H;
            plane(video + FRAME*i + offset, pixels[i%2] + offset,
                  pixels[1-i%2] + offset, w, h, shift);
            offset += w*h;
        }
        PUT(pixels[1-i%2]);
    }
    CHECK(!munmap(video, 32 * FRAME));
}
#elif defined(G4)
#include <zstd.h>
static void workload(void) {
    size_t n = 16u << 20;
    unsigned char *input_bytes = input("/data", n*2);
    size_t capacity = ZSTD_compressBound(n);
    void *compressed = malloc(capacity), *decoded = malloc(n);
    CHECK(decoded && compressed);
    for (unsigned j = 0; j < 2; j++) {
        const unsigned char *src = input_bytes + ((seed + j) & 1) * n;
        size_t c = ZSTD_compress(compressed, capacity, src, n, j ? 9 : 3);
        CHECK(!ZSTD_isError(c));
        PUT(c);
        emit(compressed, c);
        size_t d = ZSTD_decompress(decoded, n, compressed, c);
        CHECK(d == n && !memcmp(decoded, src, n));
        PUT(d);
        emit(decoded, d);
    }
    free(compressed);
    free(decoded);
    CHECK(!munmap(input_bytes, n*2));
}
#endif
