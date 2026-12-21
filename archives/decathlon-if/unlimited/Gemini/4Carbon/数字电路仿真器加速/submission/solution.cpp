#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <cstdlib>
#include <vector>
#include <algorithm>
#include <memory>
#include <immintrin.h>
#include <omp.h>

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

static inline uint64_t splitmix64_next(uint64_t* s) {
    uint64_t z = (*s += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}

static inline uint64_t mix64(uint64_t x) {
    return splitmix64_next(&x);
}

// Fast AVX2 64x64 bit-matrix transpose
static inline void pack_32x64_bytes_vec(__m256i r0, __m256i r1, __m256i r2, __m256i r3,
                                        __m256i r4, __m256i r5, __m256i r6, __m256i r7,
                                        __m256i out[8]) {
    const __m256i shuf2 = _mm256_setr_epi8(
        0, 8, 1, 9, 2, 10, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15,
        0, 8, 1, 9, 2, 10, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15
    );
    r0 = _mm256_shuffle_epi8(r0, shuf2);
    r1 = _mm256_shuffle_epi8(r1, shuf2);
    r2 = _mm256_shuffle_epi8(r2, shuf2);
    r3 = _mm256_shuffle_epi8(r3, shuf2);
    r4 = _mm256_shuffle_epi8(r4, shuf2);
    r5 = _mm256_shuffle_epi8(r5, shuf2);
    r6 = _mm256_shuffle_epi8(r6, shuf2);
    r7 = _mm256_shuffle_epi8(r7, shuf2);

    __m256i u0 = _mm256_unpacklo_epi16(r0, r1);
    __m256i u1 = _mm256_unpackhi_epi16(r0, r1);
    __m256i u2 = _mm256_unpacklo_epi16(r2, r3);
    __m256i u3 = _mm256_unpackhi_epi16(r2, r3);
    __m256i u4 = _mm256_unpacklo_epi16(r4, r5);
    __m256i u5 = _mm256_unpackhi_epi16(r4, r5);
    __m256i u6 = _mm256_unpacklo_epi16(r6, r7);
    __m256i u7 = _mm256_unpackhi_epi16(r6, r7);

    __m256i v0 = _mm256_unpacklo_epi32(u0, u2);
    __m256i v1 = _mm256_unpackhi_epi32(u0, u2);
    __m256i v2 = _mm256_unpacklo_epi32(u1, u3);
    __m256i v3 = _mm256_unpackhi_epi32(u1, u3);
    __m256i v4 = _mm256_unpacklo_epi32(u4, u6);
    __m256i v5 = _mm256_unpackhi_epi32(u4, u6);
    __m256i v6 = _mm256_unpacklo_epi32(u5, u7);
    __m256i v7 = _mm256_unpackhi_epi32(u5, u7);

    const __m256i fix16 = _mm256_setr_epi8(
        0, 1, 8, 9, 2, 3, 10, 11, 4, 5, 12, 13, 6, 7, 14, 15,
        0, 1, 8, 9, 2, 3, 10, 11, 4, 5, 12, 13, 6, 7, 14, 15
    );
    v0 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v0, 0xD8), fix16);
    v1 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v1, 0xD8), fix16);
    v2 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v2, 0xD8), fix16);
    v3 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v3, 0xD8), fix16);
    v4 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v4, 0xD8), fix16);
    v5 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v5, 0xD8), fix16);
    v6 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v6, 0xD8), fix16);
    v7 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v7, 0xD8), fix16);

    out[0] = _mm256_permute2x128_si256(v0, v4, 0x20);
    out[1] = _mm256_permute2x128_si256(v0, v4, 0x31);
    out[2] = _mm256_permute2x128_si256(v1, v5, 0x20);
    out[3] = _mm256_permute2x128_si256(v1, v5, 0x31);
    out[4] = _mm256_permute2x128_si256(v2, v6, 0x20);
    out[5] = _mm256_permute2x128_si256(v2, v6, 0x31);
    out[6] = _mm256_permute2x128_si256(v3, v7, 0x20);
    out[7] = _mm256_permute2x128_si256(v3, v7, 0x31);
}

static inline void pack_32x64_bytes(const uint64_t* __restrict p, __m256i out[8]) {
    pack_32x64_bytes_vec(
        _mm256_loadu_si256((const __m256i*)(p + 0)),  _mm256_loadu_si256((const __m256i*)(p + 4)),
        _mm256_loadu_si256((const __m256i*)(p + 8)),  _mm256_loadu_si256((const __m256i*)(p + 12)),
        _mm256_loadu_si256((const __m256i*)(p + 16)), _mm256_loadu_si256((const __m256i*)(p + 20)),
        _mm256_loadu_si256((const __m256i*)(p + 24)), _mm256_loadu_si256((const __m256i*)(p + 28)),
        out
    );
}

static inline void transpose64x64(uint64_t x[64]) {
    __m256i lo[8], hi[8];
    pack_32x64_bytes(x, lo);
    pack_32x64_bytes(x + 32, hi);
    for (int B = 0; B < 8; B++) {
        __m256i vlo = lo[B], vhi = hi[B];
        #pragma GCC unroll 8
        for (int bit = 7; bit >= 0; bit--) {
            uint32_t mlo = (uint32_t)_mm256_movemask_epi8(vlo);
            uint32_t mhi = (uint32_t)_mm256_movemask_epi8(vhi);
            x[B * 8 + bit] = (uint64_t)mlo | ((uint64_t)mhi << 32);
            vlo = _mm256_add_epi8(vlo, vlo);
            vhi = _mm256_add_epi8(vhi, vhi);
        }
    }
}

// Register-direct 64x16 transpose from 4 YMM registers (w0..w3 each holding 16 uint16_t) -> ZERO store-forwarding stalls!
static inline void transpose64x16_ymm(__m256i w0, __m256i w1, __m256i w2, __m256i w3, uint64_t* __restrict out64) {
    const __m256i shuf = _mm256_setr_epi8(
        0, 2, 4, 6, 8, 10, 12, 14, 1, 3, 5, 7, 9, 11, 13, 15,
        0, 2, 4, 6, 8, 10, 12, 14, 1, 3, 5, 7, 9, 11, 13, 15
    );
    auto split32 = [&](__m256i p0, __m256i p1, __m256i& b0, __m256i& b1) {
        __m256i u0 = _mm256_permute4x64_epi64(_mm256_shuffle_epi8(p0, shuf), 0xD8);
        __m256i u1 = _mm256_permute4x64_epi64(_mm256_shuffle_epi8(p1, shuf), 0xD8);
        b0 = _mm256_permute2x128_si256(u0, u1, 0x20);
        b1 = _mm256_permute2x128_si256(u0, u1, 0x31);
    };
    __m256i lo0, lo1, hi0, hi1;
    split32(w0, w1, lo0, lo1);
    split32(w2, w3, hi0, hi1);
    for (int bit = 7; bit >= 0; bit--) {
        out64[bit]     = (uint64_t)(uint32_t)_mm256_movemask_epi8(lo0) | ((uint64_t)(uint32_t)_mm256_movemask_epi8(hi0) << 32);
        out64[8 + bit] = (uint64_t)(uint32_t)_mm256_movemask_epi8(lo1) | ((uint64_t)(uint32_t)_mm256_movemask_epi8(hi1) << 32);
        lo0 = _mm256_add_epi8(lo0, lo0); hi0 = _mm256_add_epi8(hi0, hi0);
        lo1 = _mm256_add_epi8(lo1, lo1); hi1 = _mm256_add_epi8(hi1, hi1);
    }
}

static inline void transpose64x16(const uint16_t* __restrict in16, uint64_t* __restrict out64) {
    transpose64x16_ymm(
        _mm256_loadu_si256((const __m256i*)(in16 + 0)),
        _mm256_loadu_si256((const __m256i*)(in16 + 16)),
        _mm256_loadu_si256((const __m256i*)(in16 + 32)),
        _mm256_loadu_si256((const __m256i*)(in16 + 48)),
        out64
    );
}

// Register-direct 64x32 transpose from 8 YMM registers (d0..d7 each holding 8 uint32_t) -> ZERO store-forwarding stalls!
static inline void transpose64x32_ymm(const __m256i d[8], uint64_t* __restrict out64) {
    const __m256i shuf = _mm256_setr_epi8(
        0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15,
        0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15
    );
    const __m256i fix = _mm256_setr_epi32(0, 4, 1, 5, 2, 6, 3, 7);
    auto split32 = [&](const __m256i* p, __m256i b[4]) {
        __m256i a0 = _mm256_shuffle_epi8(p[0], shuf);
        __m256i a1 = _mm256_shuffle_epi8(p[1], shuf);
        __m256i a2 = _mm256_shuffle_epi8(p[2], shuf);
        __m256i a3 = _mm256_shuffle_epi8(p[3], shuf);
        __m256i u0 = _mm256_permutevar8x32_epi32(_mm256_unpacklo_epi32(a0, a1), fix);
        __m256i u1 = _mm256_permutevar8x32_epi32(_mm256_unpackhi_epi32(a0, a1), fix);
        __m256i u2 = _mm256_permutevar8x32_epi32(_mm256_unpacklo_epi32(a2, a3), fix);
        __m256i u3 = _mm256_permutevar8x32_epi32(_mm256_unpackhi_epi32(a2, a3), fix);
        b[0] = _mm256_permute2x128_si256(u0, u2, 0x20);
        b[1] = _mm256_permute2x128_si256(u0, u2, 0x31);
        b[2] = _mm256_permute2x128_si256(u1, u3, 0x20);
        b[3] = _mm256_permute2x128_si256(u1, u3, 0x31);
    };
    __m256i lo[4], hi[4];
    split32(d, lo);
    split32(d + 4, hi);
    for (int B = 0; B < 4; B++) {
        __m256i vlo = lo[B], vhi = hi[B];
        #pragma GCC unroll 8
        for (int bit = 7; bit >= 0; bit--) {
            out64[B * 8 + bit] = (uint64_t)(uint32_t)_mm256_movemask_epi8(vlo) | ((uint64_t)(uint32_t)_mm256_movemask_epi8(vhi) << 32);
            vlo = _mm256_add_epi8(vlo, vlo);
            vhi = _mm256_add_epi8(vhi, vhi);
        }
    }
}

static inline void transpose64x32(const uint32_t* __restrict in32, uint64_t* __restrict out64) {
    __m256i d[8];
    for (int k = 0; k < 8; k++) d[k] = _mm256_loadu_si256((const __m256i*)(in32 + k * 8));
    transpose64x32_ymm(d, out64);
}

static inline void transpose64x64_ymm(const __m256i q[16], uint64_t* __restrict out64) {
    __m256i lo[8], hi[8];
    pack_32x64_bytes_vec(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], lo);
    pack_32x64_bytes_vec(q[8], q[9], q[10], q[11], q[12], q[13], q[14], q[15], hi);
    for (int B = 0; B < 8; B++) {
        __m256i vlo = lo[B], vhi = hi[B];
        #pragma GCC unroll 8
        for (int bit = 7; bit >= 0; bit--) {
            out64[B * 8 + bit] = (uint64_t)(uint32_t)_mm256_movemask_epi8(vlo) | ((uint64_t)(uint32_t)_mm256_movemask_epi8(vhi) << 32);
            vlo = _mm256_add_epi8(vlo, vlo);
            vhi = _mm256_add_epi8(vhi, vhi);
        }
    }
}

static inline void transpose64x64_direct(const uint64_t* __restrict in64, uint64_t* __restrict out64) {
    __m256i lo[8], hi[8];
    pack_32x64_bytes(in64, lo);
    pack_32x64_bytes(in64 + 32, hi);
    for (int B = 0; B < 8; B++) {
        __m256i vlo = lo[B], vhi = hi[B];
        #pragma GCC unroll 8
        for (int bit = 7; bit >= 0; bit--) {
            out64[B * 8 + bit] = (uint64_t)(uint32_t)_mm256_movemask_epi8(vlo) | ((uint64_t)(uint32_t)_mm256_movemask_epi8(vhi) << 32);
            vlo = _mm256_add_epi8(vlo, vlo);
            vhi = _mm256_add_epi8(vhi, vhi);
        }
    }
}

static inline void gather_buf_to_planes(uint64_t planes[4][64], const void* src_vec256, int W) {
    const __m256i* src = reinterpret_cast<const __m256i*>(src_vec256);
    for (int bit = 0; bit < W; bit += 4) {
        __m256i b0 = _mm256_load_si256(&src[bit + 0]);
        __m256i b1 = _mm256_load_si256(&src[bit + 1]);
        __m256i b2 = _mm256_load_si256(&src[bit + 2]);
        __m256i b3 = _mm256_load_si256(&src[bit + 3]);
        __m256i t0 = _mm256_unpacklo_epi64(b0, b1);
        __m256i t1 = _mm256_unpackhi_epi64(b0, b1);
        __m256i t2 = _mm256_unpacklo_epi64(b2, b3);
        __m256i t3 = _mm256_unpackhi_epi64(b2, b3);
        _mm256_store_si256((__m256i*)(&planes[0][bit]), _mm256_permute2x128_si256(t0, t2, 0x20));
        _mm256_store_si256((__m256i*)(&planes[1][bit]), _mm256_permute2x128_si256(t1, t3, 0x20));
        _mm256_store_si256((__m256i*)(&planes[2][bit]), _mm256_permute2x128_si256(t0, t2, 0x31));
        _mm256_store_si256((__m256i*)(&planes[3][bit]), _mm256_permute2x128_si256(t1, t3, 0x31));
    }
}

static inline void scatter_planes_to_buf(void* dst_vec256, const uint64_t planes[4][64], int W) {
    __m256i* dst = reinterpret_cast<__m256i*>(dst_vec256);
    for (int bit = 0; bit < W; bit += 4) {
        __m256i r0 = _mm256_loadu_si256((const __m256i*)(&planes[0][bit]));
        __m256i r1 = _mm256_loadu_si256((const __m256i*)(&planes[1][bit]));
        __m256i r2 = _mm256_loadu_si256((const __m256i*)(&planes[2][bit]));
        __m256i r3 = _mm256_loadu_si256((const __m256i*)(&planes[3][bit]));
        __m256i t0 = _mm256_unpacklo_epi64(r0, r1);
        __m256i t1 = _mm256_unpackhi_epi64(r0, r1);
        __m256i t2 = _mm256_unpacklo_epi64(r2, r3);
        __m256i t3 = _mm256_unpackhi_epi64(r2, r3);
        _mm256_store_si256(&dst[bit + 0], _mm256_permute2x128_si256(t0, t2, 0x20));
        _mm256_store_si256(&dst[bit + 1], _mm256_permute2x128_si256(t1, t3, 0x20));
        _mm256_store_si256(&dst[bit + 2], _mm256_permute2x128_si256(t0, t2, 0x31));
        _mm256_store_si256(&dst[bit + 3], _mm256_permute2x128_si256(t1, t3, 0x31));
    }
}

static inline void transpose16x64_to_u16(const uint64_t in_planes[16], uint16_t out16[64]) {
    __m256i r0 = _mm256_loadu_si256((const __m256i*)(in_planes + 0));
    __m256i r1 = _mm256_loadu_si256((const __m256i*)(in_planes + 4));
    __m256i r2 = _mm256_loadu_si256((const __m256i*)(in_planes + 8));
    __m256i r3 = _mm256_loadu_si256((const __m256i*)(in_planes + 12));
    const __m256i shuf2 = _mm256_setr_epi8(
        0, 8, 1, 9, 2, 10, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15,
        0, 8, 1, 9, 2, 10, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15
    );
    r0 = _mm256_shuffle_epi8(r0, shuf2);
    r1 = _mm256_shuffle_epi8(r1, shuf2);
    r2 = _mm256_shuffle_epi8(r2, shuf2);
    r3 = _mm256_shuffle_epi8(r3, shuf2);
    __m256i u0 = _mm256_unpacklo_epi16(r0, r1);
    __m256i u1 = _mm256_unpackhi_epi16(r0, r1);
    __m256i u2 = _mm256_unpacklo_epi16(r2, r3);
    __m256i u3 = _mm256_unpackhi_epi16(r2, r3);
    __m256i v0 = _mm256_unpacklo_epi32(u0, u2);
    __m256i v1 = _mm256_unpackhi_epi32(u0, u2);
    __m256i v2 = _mm256_unpacklo_epi32(u1, u3);
    __m256i v3 = _mm256_unpackhi_epi32(u1, u3);
    const __m256i fix16 = _mm256_setr_epi8(
        0, 1, 8, 9, 2, 3, 10, 11, 4, 5, 12, 13, 6, 7, 14, 15,
        0, 1, 8, 9, 2, 3, 10, 11, 4, 5, 12, 13, 6, 7, 14, 15
    );
    v0 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v0, 0xD8), fix16);
    v1 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v1, 0xD8), fix16);
    v2 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v2, 0xD8), fix16);
    v3 = _mm256_shuffle_epi8(_mm256_permute4x64_epi64(v3, 0xD8), fix16);
    const __m256i z = _mm256_setzero_si256();
    __m256i b[8] = {
        _mm256_permute2x128_si256(v0, z, 0x20), _mm256_permute2x128_si256(v0, z, 0x31),
        _mm256_permute2x128_si256(v1, z, 0x20), _mm256_permute2x128_si256(v1, z, 0x31),
        _mm256_permute2x128_si256(v2, z, 0x20), _mm256_permute2x128_si256(v2, z, 0x31),
        _mm256_permute2x128_si256(v3, z, 0x20), _mm256_permute2x128_si256(v3, z, 0x31)
    };
    for (int B = 0; B < 8; B++) {
        __m256i vlo = b[B];
        #pragma GCC unroll 8
        for (int bit = 7; bit >= 0; bit--) {
            out16[B * 8 + bit] = (uint16_t)(uint32_t)_mm256_movemask_epi8(vlo);
            vlo = _mm256_add_epi8(vlo, vlo);
        }
    }
}

static inline void transpose32x64_to_u32(const uint64_t in_planes[32], uint32_t out32[64]) {
    __m256i lo[8];
    pack_32x64_bytes(in_planes, lo);
    for (int B = 0; B < 8; B++) {
        __m256i vlo = lo[B];
        #pragma GCC unroll 8
        for (int bit = 7; bit >= 0; bit--) {
            out32[B * 8 + bit] = (uint32_t)_mm256_movemask_epi8(vlo);
            vlo = _mm256_add_epi8(vlo, vlo);
        }
    }
}

namespace {

enum OpKind : uint8_t {
    OP_AND   = 0,
    OP_OR    = 1,
    OP_ANDN  = 2,
    OP_XOR   = 3,
    OP_MUX0  = 4,
    OP_MUX1  = 5,
    OP_FA    = 6,
    OP_HA    = 7,
    OP_COUT  = 8,
    OP_FA_T  = 9,
    OP_FA_AB = 10,
    OP_FA_TC = 11
};
static inline bool is_partner_op(uint8_t op) { return op >= OP_COUT; }

struct SimpNode {
    uint8_t op;
    int a, b, c;
};

// Scheduled instruction node with pre-attached exact next-use indices (eliminating use_flat & hash tables in JIT!)
struct SchedNode {
    uint8_t op;
    int a, b, c;
    int nu_a, nu_b, nu_c, nu_out;
};

struct CseCache {
    struct Entry { uint64_t key; int32_t val; int32_t pad; };
    static constexpr size_t MAX_SIZE = 1 << 16;
    size_t mask = (1 << 15) - 1;
    bool four_way = false;
    std::vector<Entry> tab;
    CseCache() : tab(MAX_SIZE, {0ULL, -1, 0}) {}

    void reset(size_t sz, bool use_4way) {
        mask = sz - 1;
        four_way = use_4way;
        std::memset(tab.data(), 0, sz * sizeof(Entry));
    }
    static inline uint64_t pack(uint8_t op, int a, int b, int c) {
        return ((uint64_t)(op + 1) << 60) |
               ((uint64_t)(uint32_t)a << 40) |
               ((uint64_t)(uint32_t)b << 20) |
               (uint64_t)(uint32_t)c;
    }
    inline size_t idx_of(uint64_t k) const {
        k ^= k >> 30; k *= 0xBF58476D1CE4E5B9ULL; k ^= k >> 27;
        return (size_t)k & mask;
    }
    int find(uint64_t k) const {
        size_t b = idx_of(k);
        if (!four_way) {
            if (tab[b].key == k) return tab[b].val;
            if (tab[b ^ 1].key == k) return tab[b ^ 1].val;
            return -1;
        }
        size_t i = b & ~size_t(3);
        if (tab[i + 0].key == k) return tab[i + 0].val;
        if (tab[i + 1].key == k) return tab[i + 1].val;
        if (tab[i + 2].key == k) return tab[i + 2].val;
        if (tab[i + 3].key == k) return tab[i + 3].val;
        return -1;
    }
    void insert(uint64_t k, int v) {
        size_t b = idx_of(k);
        if (!four_way) {
            if (tab[b].key == 0 || tab[b].key == k) { tab[b].key = k; tab[b].val = v; }
            else { tab[b ^ 1].key = k; tab[b ^ 1].val = v; }
            return;
        }
        size_t i = b & ~size_t(3);
        for (size_t d = 0; d < 4; d++) {
            if (tab[i + d].key == 0 || tab[i + d].key == k) {
                tab[i + d].key = k; tab[i + d].val = v; return;
            }
        }
        tab[b].key = k; tab[b].val = v;
    }
};

struct Synth3Plan {
    uint8_t cost;
    uint8_t op1, a1, b1;
    uint8_t op2, a2, b2, out_inv;
};

struct Synth3Table {
    Synth3Plan plan[128];
    Synth3Table() {
        for (int i = 0; i < 128; i++) plan[i] = {99, 0, 0, 0, 0, 0, 0, 0};
        const uint8_t vtt[3] = {0xAA, 0xCC, 0xF0};
        for (int op1 = 0; op1 < 2; op1++) {
            for (int l1 = 0; l1 < 6; l1++) {
                uint8_t t1_a = (l1 & 1) ? (uint8_t)~vtt[l1 >> 1] : vtt[l1 >> 1];
                for (int l2 = l1 + 1; l2 < 6; l2++) {
                    if ((l1 >> 1) == (l2 >> 1)) continue;
                    uint8_t t1_b = (l2 & 1) ? (uint8_t)~vtt[l2 >> 1] : vtt[l2 >> 1];
                    uint8_t g1 = (op1 == 0) ? (t1_a & t1_b) : (t1_a ^ t1_b);
                    uint8_t src_tt[4] = {vtt[0], vtt[1], vtt[2], g1};
                    for (int op2 = 0; op2 < 2; op2++) {
                        for (int l3 = 0; l3 < 6; l3++) {
                            uint8_t t2_a = (l3 & 1) ? (uint8_t)~src_tt[l3 >> 1] : src_tt[l3 >> 1];
                            for (int l4 = 6; l4 < 8; l4++) {
                                uint8_t t2_b = (l4 & 1) ? (uint8_t)~src_tt[3] : src_tt[3];
                                uint8_t g2 = (op2 == 0) ? (t2_a & t2_b) : (t2_a ^ t2_b);
                                int inv = g2 & 1;
                                uint8_t canon = inv ? (uint8_t)~g2 : g2;
                                if (canon < 128 && plan[canon].cost > 2) {
                                    plan[canon] = {2, (uint8_t)op1, (uint8_t)l1, (uint8_t)l2,
                                                      (uint8_t)op2, (uint8_t)l3, (uint8_t)l4, (uint8_t)inv};
                                }
                            }
                        }
                    }
                }
            }
        }
    }
};
static const Synth3Table G_SYNTH3;

struct Cut6 {
    uint8_t n;
    int vars[6];
    uint64_t tt;
};

static const uint64_t CUT_VAR_TT[6] = {
    0xAAAAAAAAAAAAAAAAULL, 0xCCCCCCCCCCCCCCCCULL, 0xF0F0F0F0F0F0F0F0ULL,
    0xFF00FF00FF00FF00ULL, 0xFFFF0000FFFF0000ULL, 0xFFFFFFFF00000000ULL
};

static const uint64_t CUT_MASK0[6] = {
    0x5555555555555555ULL, 0x3333333333333333ULL, 0x0F0F0F0F0F0F0F0FULL,
    0x00FF00FF00FF00FFULL, 0x0000FFFF0000FFFFULL, 0x00000000FFFFFFFFULL
};

static inline int merge_sorted_vars(const int* a, int na, const int* b, int nb, int* dst, int max_k) {
    int i = 0, j = 0, k = 0;
    while (i < na && j < nb) {
        int va = a[i], vb = b[j];
        int v = (va <= vb) ? va : vb;
        if (k == max_k) return max_k + 1;
        dst[k++] = v;
        i += (va == v);
        j += (vb == v);
    }
    while (i < na) {
        if (k == max_k) return max_k + 1;
        dst[k++] = a[i++];
    }
    while (j < nb) {
        if (k == max_k) return max_k + 1;
        dst[k++] = b[j++];
    }
    return k;
}

struct StretchLut {
    uint64_t s2[6][6][16];
    uint8_t trip_idx[6][6][6];
    uint64_t s3[20][256];
    StretchLut() {
        std::memset(s2, 0, sizeof(s2));
        std::memset(trip_idx, 0, sizeof(trip_idx));
        for (int b0 = 0; b0 < 6; b0++) {
            uint64_t v0 = CUT_VAR_TT[b0];
            for (int b1 = b0 + 1; b1 < 6; b1++) {
                uint64_t v1 = CUT_VAR_TT[b1];
                uint64_t m[4] = {~v0 & ~v1, v0 & ~v1, ~v0 & v1, v0 & v1};
                for (int tt = 0; tt < 16; tt++) {
                    uint64_t r = 0;
                    for (int k = 0; k < 4; k++) if ((tt >> k) & 1) r |= m[k];
                    s2[b0][b1][tt] = r;
                }
            }
        }
        int tid = 0;
        for (int b0 = 0; b0 < 6; b0++) {
            uint64_t v0 = CUT_VAR_TT[b0];
            for (int b1 = b0 + 1; b1 < 6; b1++) {
                uint64_t v1 = CUT_VAR_TT[b1];
                for (int b2 = b1 + 1; b2 < 6; b2++) {
                    uint64_t v2 = CUT_VAR_TT[b2];
                    trip_idx[b0][b1][b2] = (uint8_t)tid;
                    uint64_t m[8] = {
                        ~v0 & ~v1 & ~v2, v0 & ~v1 & ~v2, ~v0 & v1 & ~v2, v0 & v1 & ~v2,
                        ~v0 & ~v1 &  v2, v0 & ~v1 &  v2, ~v0 & v1 &  v2, v0 & v1 &  v2
                    };
                    for (int tt = 0; tt < 256; tt++) {
                        uint64_t r = 0;
                        for (int k = 0; k < 8; k++) if ((tt >> k) & 1) r |= m[k];
                        s3[tid][tt] = r;
                    }
                    tid++;
                }
            }
        }
    }
};
static const StretchLut G_STRETCH;

static inline int find_var_pos_branchless(int v, int un, const int* u_vars) {
    int p = 0;
    for (int b = 1; b < un; b++) p += (u_vars[b] == v) ? b : 0;
    return p;
}

static inline uint64_t stretch_cut(const Cut6& c_in, int un, const int* u_vars) {
    const int cn = c_in.n;
    if (cn == 0 || cn == un) return c_in.tt;
    if (cn == 1) {
        int b0 = find_var_pos_branchless(c_in.vars[0], un, u_vars);
        return (c_in.tt & 1ULL) ? ~CUT_VAR_TT[b0] : CUT_VAR_TT[b0];
    }
    if (cn == 2) {
        int b0 = find_var_pos_branchless(c_in.vars[0], un, u_vars);
        int b1 = find_var_pos_branchless(c_in.vars[1], un, u_vars);
        return G_STRETCH.s2[b0][b1][c_in.tt & 0xFULL];
    }
    if (cn == 3) {
        int b0 = find_var_pos_branchless(c_in.vars[0], un, u_vars);
        int b1 = find_var_pos_branchless(c_in.vars[1], un, u_vars);
        int b2 = find_var_pos_branchless(c_in.vars[2], un, u_vars);
        return G_STRETCH.s3[G_STRETCH.trip_idx[b0][b1][b2]][c_in.tt & 0xFFULL];
    }
    if (cn == 4) {
        int b0 = find_var_pos_branchless(c_in.vars[0], un, u_vars);
        int b1 = find_var_pos_branchless(c_in.vars[1], un, u_vars);
        int b2 = find_var_pos_branchless(c_in.vars[2], un, u_vars);
        int b3 = find_var_pos_branchless(c_in.vars[3], un, u_vars);
        uint8_t tid = G_STRETCH.trip_idx[b0][b1][b2];
        uint64_t lo = G_STRETCH.s3[tid][c_in.tt & 0xFFULL];
        uint64_t hi = G_STRETCH.s3[tid][(c_in.tt >> 8) & 0xFFULL];
        uint64_t m3 = CUT_VAR_TT[b3];
        return (lo & ~m3) | (hi & m3);
    }
    // cn == 5 (since cn < un <= 6): un MUST be 6, so exactly 1 variable out of 0..5 is missing!
    int b_sum = find_var_pos_branchless(c_in.vars[0], 6, u_vars)
              + find_var_pos_branchless(c_in.vars[1], 6, u_vars)
              + find_var_pos_branchless(c_in.vars[2], 6, u_vars)
              + find_var_pos_branchless(c_in.vars[3], 6, u_vars)
              + find_var_pos_branchless(c_in.vars[4], 6, u_vars);
    int b_miss = 15 - b_sum;
    uint64_t x = _pdep_u64((uint32_t)c_in.tt, CUT_MASK0[b_miss]);
    return x | (x << (1 << b_miss));
}

static inline void minimize_cut(Cut6& ct) {
    for (int i = (int)ct.n - 1; i >= 0; i--) {
        int sh = 1 << i;
        if (__builtin_expect(((ct.tt ^ (ct.tt >> sh)) & CUT_MASK0[i]) == 0, 0)) {
            uint64_t x = _pext_u64(ct.tt, CUT_MASK0[i]);
            ct.tt = x | (x << 32);
            for (int j = i; j + 1 < ct.n; j++) ct.vars[j] = ct.vars[j + 1];
            ct.n--;
        }
    }
}

struct CutCache {
    struct Entry {
        uint64_t tt;
        int vars[6];
        int32_t lit;
        uint8_t n;
        uint8_t used;
    };
    static constexpr size_t SIZE = 1 << 14; // 8K * 36B = 288 KB (ultra-fast L2 hit!)
    std::vector<Entry> tab;
    CutCache() : tab(SIZE) {
        for (auto& e : tab) e.used = 0;
    }
    static inline size_t hash_cut(uint8_t n, const int* vars, uint64_t tt) {
        uint64_t h = tt ^ ((uint64_t)n * 0x9E3779B97F4A7C15ULL);
        for (int i = 0; i < n; i++) h = (h ^ (uint32_t)vars[i]) * 0xBF58476D1CE4E5B9ULL;
        return (size_t)(h ^ (h >> 31)) & (SIZE - 1);
    }
    static inline bool eq(const Entry& e, uint8_t n, const int* vars, uint64_t tt) {
        if (!e.used || e.n != n || e.tt != tt) return false;
        for (int i = 0; i < n; i++) if (e.vars[i] != vars[i]) return false;
        return true;
    }
    int find(uint8_t n, const int* vars, uint64_t tt) const {
        size_t i = hash_cut(n, vars, tt);
        if (eq(tab[i], n, vars, tt)) return tab[i].lit;
        if (eq(tab[i ^ 1], n, vars, tt)) return tab[i ^ 1].lit;
        return -1;
    }
    void insert(uint8_t n, const int* vars, uint64_t tt, int32_t lit) {
        size_t i = hash_cut(n, vars, tt);
        size_t dst = (!tab[i].used || eq(tab[i], n, vars, tt)) ? i : (i ^ 1);
        tab[dst].tt = tt;
        for (int j = 0; j < n; j++) tab[dst].vars[j] = vars[j];
        tab[dst].lit = lit;
        tab[dst].n = n;
        tab[dst].used = 1;
    }
};

static constexpr int HOT_DISP8_2B = 54;
static constexpr int HOT_DISP8_3B = 56;
static constexpr int PI_SLOT_BASE = 112;

struct JitEmitter {
    std::vector<uint8_t> code;
    uint8_t* cur = nullptr;
    uint8_t* end_cap = nullptr;

    void reset_and_reserve(size_t bytes) {
        if (code.size() < bytes) code.resize(bytes);
        cur = code.data();
        end_cap = cur + code.size();
    }
    inline void ensure_space(size_t extra) {
        if (__builtin_expect((size_t)(end_cap - cur) < extra, 0)) {
            size_t off = (size_t)(cur - code.data());
            code.resize(std::max(code.size() * 2, off + extra + 4096));
            cur = code.data() + off;
            end_cap = code.data() + code.size();
        }
    }
    inline size_t byte_size() const { return (size_t)(cur - code.data()); }
    inline void emit8(uint8_t b) { *cur++ = b; }
    inline void emit32(int32_t v) {
        std::memcpy(cur, &v, 4);
        cur += 4;
    }

    void emit_vex_rr(uint8_t opcode, int dst, int src1, int src2, int L = 1) {
        if (opcode != 0xDF && src2 >= 8 && src1 < 8) std::swap(src1, src2);
        int R = (dst >> 3) & 1;
        int B = (src2 >> 3) & 1;
        uint8_t vvvv = (uint8_t)((~src1) & 0xF);
        if (B == 0) {
            emit8(0xC5);
            emit8((uint8_t)(((R ^ 1) << 7) | (vvvv << 3) | (L << 2) | 1));
        } else {
            emit8(0xC4);
            emit8((uint8_t)(((R ^ 1) << 7) | (1 << 6) | ((B ^ 1) << 5) | 1));
            emit8((uint8_t)((vvvv << 3) | (L << 2) | 1));
        }
        emit8(opcode);
        emit8((uint8_t)(0xC0 | ((dst & 7) << 3) | (src2 & 7)));
    }

    void emit_vex_slot(uint8_t opcode, int reg_field, int vvvv_reg, int slot) {
        // rcx points to buf + 4! So rcx covers slots 0..7 in disp8 [-128..+96], and gprs[0..12] cover slots 8..111!
        int gpr = 1;
        int32_t disp = (slot - 4) * 32;
        if (slot >= 8 && slot < 112) {
            static const int gprs[13] = {0, 2, 3, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15};
            int grp = (slot - 8) >> 3;
            int center = 12 + grp * 8;
            gpr = gprs[grp];
            disp = (slot - center) * 32;
        }
        int R = (reg_field >> 3) & 1;
        int B = (gpr >> 3) & 1;
        uint8_t vvvv = (uint8_t)((~vvvv_reg) & 0xF);
        if (B == 0) {
            emit8(0xC5);
            emit8((uint8_t)(((R ^ 1) << 7) | (vvvv << 3) | (1 << 2) | 1));
        } else {
            emit8(0xC4);
            emit8((uint8_t)(((R ^ 1) << 7) | (1 << 6) | ((B ^ 1) << 5) | 1));
            emit8((uint8_t)((vvvv << 3) | (1 << 2) | 1));
        }
        emit8(opcode);
        int low3 = gpr & 7;
        if (disp == 0 && low3 != 5) {
            emit8((uint8_t)(0x00 | ((reg_field & 7) << 3) | low3));
        } else if (disp >= -128 && disp <= 127) {
            emit8((uint8_t)(0x40 | ((reg_field & 7) << 3) | low3));
            emit8((uint8_t)(int8_t)disp);
        } else {
            emit8((uint8_t)(0x80 | ((reg_field & 7) << 3) | low3));
            emit32(disp);
        }
    }

    void emit_vex_xmm_rsp(uint8_t opcode, int xmm_reg, int32_t disp) {
        int R = (xmm_reg >> 3) & 1;
        emit8(0xC5);
        emit8((uint8_t)(((R ^ 1) << 7) | (0xF << 3) | (0 << 2) | 1));
        emit8(opcode);
        if (disp == 0) {
            emit8((uint8_t)(0x00 | ((xmm_reg & 7) << 3) | 4));
            emit8(0x24);
        } else if (disp >= -128 && disp <= 127) {
            emit8((uint8_t)(0x40 | ((xmm_reg & 7) << 3) | 4));
            emit8(0x24);
            emit8((uint8_t)(int8_t)disp);
        } else {
            emit8((uint8_t)(0x80 | ((xmm_reg & 7) << 3) | 4));
            emit8(0x24);
            emit32(disp);
        }
    }

    void emit_lea_rcx(int dst_gpr, int32_t disp) {
        uint8_t rex = 0x48 | (((dst_gpr >> 3) & 1) << 2);
        emit8(rex);
        emit8(0x8D);
        emit8((uint8_t)(0x80 | ((dst_gpr & 7) << 3) | 1));
        emit32(disp);
    }

    void emit_prologue() {
        emit8(0x53); emit8(0x55); emit8(0x56); emit8(0x57);
        emit8(0x41); emit8(0x55);
        emit8(0x41); emit8(0x56);
        emit8(0x41); emit8(0x57);
        emit8(0x48); emit8(0x81); emit8(0xEC); emit32(160);
        for (int i = 0; i < 10; i++) emit_vex_xmm_rsp(0x7F, 6 + i, i * 16);
        static const int gprs[13] = {0, 2, 3, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15};
        for (int grp = 0; grp < 13; grp++) emit_lea_rcx(gprs[grp], (8 + grp * 8) * 32); // relative to rcx = buf + 4 -> points to buf + (12 + grp*8)!
    }

    void emit_epilogue() {
        emit8(0xC5); emit8(0xF8); emit8(0x77);
        for (int i = 0; i < 10; i++) emit_vex_xmm_rsp(0x6F, 6 + i, i * 16);
        emit8(0x48); emit8(0x81); emit8(0xC4); emit32(160);
        emit8(0x41); emit8(0x5F);
        emit8(0x41); emit8(0x5E);
        emit8(0x41); emit8(0x5D);
        emit8(0x5F); emit8(0x5E); emit8(0x5D); emit8(0x5B);
        emit8(0xC3);
    }

    void vmov_load(int dst, int slot)    { emit_vex_slot(0x6F, dst, 0, slot); }
    void vmov_store(int slot, int src)   { emit_vex_slot(0x7F, src, 0, slot); }
    void vpand_rr(int d, int s1, int s2)  { emit_vex_rr(0xDB, d, s1, s2); }
    void vpand_rm(int d, int s1, int sl)  { emit_vex_slot(0xDB, d, s1, sl); }
    void vpandn_rr(int d, int s1, int s2) { emit_vex_rr(0xDF, d, s1, s2); }
    void vpandn_rm(int d, int s1, int sl) { emit_vex_slot(0xDF, d, s1, sl); }
    void vpor_rr(int d, int s1, int s2)   { emit_vex_rr(0xEB, d, s1, s2); }
    void vpor_rm(int d, int s1, int sl)   { emit_vex_slot(0xEB, d, s1, sl); }
    void vpxor_rr(int d, int s1, int s2)  { emit_vex_rr(0xEF, d, s1, s2); }
    void vpxor_rm(int d, int s1, int sl)  { emit_vex_slot(0xEF, d, s1, sl); }
};

struct ExecutableArena {
    uint8_t* ptr = nullptr;
    size_t cap_size = 0;
    size_t used_size = 0;
    void ensure_cap(size_t sz, bool touch_pages = false) {
        if (sz > cap_size) {
            if (ptr) VirtualFree(ptr, 0, MEM_RELEASE);
            cap_size = std::max(sz, cap_size * 2);
            ptr = static_cast<uint8_t*>(VirtualAlloc(nullptr, cap_size, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE));
            if (ptr && touch_pages) {
                for (size_t off = 0; off < cap_size; off += 4096) ptr[off] = 0xC3;
            }
        }
    }
    uint8_t* alloc_total(size_t sz) {
        used_size = sz;
        if (sz == 0) return nullptr;
        ensure_cap(sz, false);
        return ptr;
    }
    void finalize() {
        if (ptr && used_size > 0) FlushInstructionCache(GetCurrentProcess(), ptr, used_size);
    }
    ~ExecutableArena() {
        if (ptr) VirtualFree(ptr, 0, MEM_RELEASE);
    }
};
static ExecutableArena G_EXEC_ARENA;

struct alignas(32) Vec256 { __m256i v; };

struct RfAddrBank {
    int h;
    int sel_slots[10];
};

struct RfReadGroup {
    int addr_bank_id;
    int h;
    int r_base;
    bool full_word = false;
    int full_slot_base = -1;
    std::vector<std::pair<int, int>> bit_targets;
};

struct RegFilePlan {
    bool active = false;
    int R = 0, W = 0, P = 0, K = 0;
    std::vector<int> we_slots;
    std::vector<std::vector<int>> waddr_slots;
    std::vector<int> wdata_slot_base;
    std::vector<uint8_t> reg_has_direct_ff;
    std::vector<uint64_t> reg_direct_mask;
    std::vector<RfAddrBank> addr_banks;
    std::vector<RfReadGroup> read_groups;
};

struct SimThreadArena {
    uint8_t* raw_buf = nullptr;
    size_t cap_threads = 0;
    size_t stride_slots = 0;
    uint8_t* raw_rf = nullptr;
    size_t cap_rf_threads = 0;
    size_t cap_per_rf = 0;
    static constexpr size_t RF_THREAD_BYTES = 4 * 256 * 64 * sizeof(uint64_t); // 512 KB max per thread (R*W == 4096 -> 128 KB used)
    static constexpr size_t ADDR_THREAD_BYTES = 256 * 256; // 64 KB default addr banks per thread

    void ensure_sim_pool(int nthreads, size_t need_slots, bool need_rf, size_t need_addr_banks, bool touch) {
        size_t nt = (size_t)std::max(1, nthreads);
        size_t sl = ((need_slots + 63) & ~size_t(63)) + 130;
        if (nt > cap_threads || sl > stride_slots) {
            if (raw_buf) VirtualFree(raw_buf, 0, MEM_RELEASE);
            cap_threads = std::max(nt, cap_threads);
            stride_slots = std::max(sl, ((stride_slots * 2) & ~size_t(63)) + 130);
            size_t tot = cap_threads * stride_slots * sizeof(Vec256);
            raw_buf = static_cast<uint8_t*>(VirtualAlloc(nullptr, tot, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE));
            if (raw_buf && touch) {
                #pragma omp parallel num_threads((int)cap_threads)
                {
                    int tid = omp_get_thread_num();
                    uint8_t* p = raw_buf + (size_t)tid * stride_slots * sizeof(Vec256);
                    size_t bytes = stride_slots * sizeof(Vec256);
                    for (size_t off = 0; off < bytes; off += 4096) p[off] = 0;
                }
            }
        }
        size_t per_rf = RF_THREAD_BYTES + ((std::max(ADDR_THREAD_BYTES, need_addr_banks * 256 + 4096) + 4095) & ~size_t(4095)) + 4160;
        if (need_rf && (nt > cap_rf_threads || raw_rf == nullptr || per_rf > cap_per_rf)) {
            if (raw_rf) VirtualFree(raw_rf, 0, MEM_RELEASE);
            cap_rf_threads = std::max(nt, cap_rf_threads);
            cap_per_rf = std::max(per_rf, cap_per_rf * 2);
            size_t tot_rf = cap_rf_threads * cap_per_rf;
            raw_rf = static_cast<uint8_t*>(VirtualAlloc(nullptr, tot_rf, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE));
            if (raw_rf && touch) {
                #pragma omp parallel num_threads((int)cap_rf_threads)
                {
                    int tid = omp_get_thread_num();
                    uint8_t* p = raw_rf + (size_t)tid * cap_per_rf;
                    for (size_t off = 0; off < cap_per_rf; off += 4096) p[off] = 0;
                }
            }
        }
    }
    inline Vec256* thread_buf(int tid) const {
        return reinterpret_cast<Vec256*>(raw_buf + (size_t)tid * stride_slots * sizeof(Vec256));
    }
    inline void* thread_rf_reg(int tid) const {
        return raw_rf + (size_t)tid * cap_per_rf;
    }
    inline uint8_t* thread_bank_addrs(int tid) const {
        return raw_rf + (size_t)tid * cap_per_rf + RF_THREAD_BYTES;
    }
    ~SimThreadArena() {
        if (raw_buf) VirtualFree(raw_buf, 0, MEM_RELEASE);
        if (raw_rf) VirtualFree(raw_rf, 0, MEM_RELEASE);
    }
};
static SimThreadArena G_SIM_ARENA;

struct alignas(16) PackedGate {
    int32_t in0, in1, in2;
    uint32_t kt; // low 28 bits: orig gate k, high 4 bits: gate type
};

struct CompilerWorkspace {
    bool warmed = false;
    std::vector<PackedGate> pg;
    std::vector<PackedGate> tpg;
    std::vector<int> outdeg;
    std::vector<int> topo;
    std::vector<uint8_t> vis;
    std::vector<int> sig_lit;
    std::vector<SimpNode> simp_nodes;
    std::vector<Cut6> node_cuts;
    std::vector<uint8_t> live;
    std::vector<int> ext_fanout;
    std::vector<int> asap;
    std::vector<int> gate_fanout;
    std::vector<int> sched_old_idx;
    std::vector<SchedNode> sched;
    std::vector<int> last_use_global;
    std::vector<int> next_ref;
    std::vector<int> sink_head;
    std::vector<int> cross_slot;
    std::vector<int> exp_head, exp_next, exp_slot;
    std::vector<uint64_t> xkey;
    std::vector<int> xval;
    std::vector<int> cell_owner;
    struct FaExtras { int cout_idx; int t_idx; int ab_idx; int tc_idx; int raw_t, raw_ab, raw_tc; };
    std::vector<FaExtras> fa_ext;
    std::vector<int> fa_ext_id;
    std::vector<uint8_t> claimed;
    std::vector<int> node_mul_id;
    std::vector<uint8_t> emitted_node;
    std::vector<uint8_t> has_sup_consumer;
    std::vector<uint8_t> color;
    std::vector<int> stk;
    CseCache cse;
    CutCache cut_cache;
    std::vector<JitEmitter> chunk_jits;
    std::vector<int> cell_of_cout_node, next_by_cin, rca_by_in0_ha;
    std::vector<uint8_t> has_prev_cin;
    std::vector<uint8_t> rf_orig_live;
    std::vector<int> rf_pseudo_node_of_sig;
    std::vector<uint64_t> rf_sub_raw;
    // Per-chunk persistent buffers so parallel JIT allocates 0 bytes!
    std::vector<std::vector<uint8_t>> jit_loc_in_mem;
    std::vector<std::vector<int>> jit_loc_slot;

    void warm_once() {
        if (warmed) return;
        warmed = true;
        constexpr size_t N = 532480;
        pg.resize(N);
        tpg.resize(N);
        outdeg.assign(N, 0);
        topo.assign(N, 0);
        vis.assign(N, 0);
        sig_lit.assign(N, 0);
        simp_nodes.resize(N); simp_nodes.clear();
        node_cuts.resize(N / 3 + 16384); node_cuts.clear();
        live.assign(N, 0);
        ext_fanout.assign(N, 0);
        asap.assign(N, 0);
        gate_fanout.assign(N, 0);
        sched_old_idx.resize(N); sched_old_idx.clear();
        sched.resize(N);
        last_use_global.assign(N, -1);
        next_ref.assign(N, 0);
        sink_head.assign(N, -1);
        cross_slot.assign(N, -1);
        exp_head.assign(N, -1);
        exp_next.assign(N / 2, 0);
        exp_slot.assign(N / 2, 0);
        xkey.assign(1 << 18, 0ULL);
        cell_owner.assign(N, -1);
        fa_ext.resize(131072); fa_ext.clear();
        fa_ext_id.assign(N, -1);
        claimed.assign(N, 0);
        node_mul_id.assign(N, -1);
        emitted_node.assign(N, 0);
        has_sup_consumer.assign(N + 4096, 0);
        color.assign(N + 4096, 0);
        stk.reserve(N);
        cell_of_cout_node.assign(N, -1);
        next_by_cin.assign(N, -1);
        rca_by_in0_ha.assign(N, -1);
        has_prev_cin.assign(N, 0);
        rf_orig_live.assign(N, 0);
        rf_pseudo_node_of_sig.assign(N, -1);
        rf_sub_raw.assign(N, 0ULL);
        chunk_jits.resize(20);
        jit_loc_in_mem.resize(20);
        jit_loc_slot.resize(20);
        for (int c = 0; c < 20; c++) {
            chunk_jits[c].reset_and_reserve(32768 * 16 + 2048);
            std::memset(chunk_jits[c].code.data(), 0, chunk_jits[c].code.size());
            jit_loc_in_mem[c].assign(33024, 0);
            jit_loc_slot[c].assign(33024, -1);
        }
        G_EXEC_ARENA.ensure_cap(8 * 1024 * 1024, true);
        int max_t = std::max(1, omp_get_max_threads());
        G_SIM_ARENA.ensure_sim_pool(max_t, 53248, true, 128, true);
    }
};

static CompilerWorkspace G_WS;

} // namespace

std::vector<uint64_t> simulate(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    if (M <= 0) return {};
    std::vector<uint64_t> ans(M, 0);
    if (T <= 0 || O <= 0) return ans;

    const int origGateBase = 2 + I + F;
    const int origN = origGateBase + G;
    const uint8_t* __restrict ctype = c.type.data();
    const int* __restrict cin0 = c.in0.data();
    const int* __restrict cin1 = c.in1.data();
    const int* __restrict cin2 = c.in2.data();

    // 1. Pre-Warmed Arena + 16-Thread Parallel Gate Packing + Single-Cache-Line Reverse-Kahn Topo + Parallel Topo Gather!
    CompilerWorkspace& ws = G_WS;
    ws.warm_once();
    int same_in_cnt = 0;
    std::vector<uint8_t>& vis = ws.vis;
    std::vector<int>& topo = ws.topo;
    topo.resize(G);
    const bool use_packed_gates = (G >= 8192 && G < (1 << 28));
    PackedGate* pg_ptr = nullptr;
    PackedGate* tpg_ptr = nullptr;
    if (G > 0) {
        std::vector<int>& outdeg = ws.outdeg;
        if (outdeg.size() < (size_t)G) outdeg.resize(G);
        if (use_packed_gates) {
            if (ws.pg.size() < (size_t)G) ws.pg.resize(G);
            if (ws.tpg.size() < (size_t)G) ws.tpg.resize(G);
            pg_ptr = ws.pg.data();
            tpg_ptr = ws.tpg.data();
            int* od_ptr = outdeg.data();
            #pragma omp parallel reduction(+:same_in_cnt)
            {
                #pragma omp for schedule(static)
                for (int k = 0; k < G; k++) od_ptr[k] = 0;
                #pragma omp for schedule(static)
                for (int k = 0; k < G; k++) {
                    uint8_t t = ctype[k];
                    int x0 = cin0[k];
                    int x1 = (t != 6) ? cin1[k] : -1;
                    int x2 = (t == 7) ? cin2[k] : -1;
                    pg_ptr[k] = {x0, x1, x2, (uint32_t)k | ((uint32_t)t << 28)};
                    int u0 = x0 - origGateBase;
                    if (u0 >= 0) __atomic_fetch_add(&od_ptr[u0], 1, __ATOMIC_RELAXED);
                    if (t != 6) {
                        if (x0 == x1) same_in_cnt++;
                        int u1 = x1 - origGateBase;
                        if (u1 >= 0) __atomic_fetch_add(&od_ptr[u1], 1, __ATOMIC_RELAXED);
                        if (t == 7) {
                            int u2 = x2 - origGateBase;
                            if (u2 >= 0) __atomic_fetch_add(&od_ptr[u2], 1, __ATOMIC_RELAXED);
                        }
                    }
                }
            }
            int wr = G;
            for (int k = 0; k < G; k++) {
                if (od_ptr[k] == 0) topo[--wr] = k;
            }
            int rd = G;
            while (rd > wr) {
                int k = topo[--rd];
                if (rd - 24 >= wr) {
                    __builtin_prefetch(&pg_ptr[topo[rd - 24]], 0, 0);
                }
                const PackedGate g = pg_ptr[k];
                uint8_t t = (uint8_t)(g.kt >> 28);
                int u0 = g.in0 - origGateBase;
                int u1 = g.in1 - origGateBase;
                if (u0 >= 0) __builtin_prefetch(&pg_ptr[u0], 0, 0);
                if (t != 6 && u1 >= 0) __builtin_prefetch(&pg_ptr[u1], 0, 0);
                if (u0 >= 0 && --od_ptr[u0] == 0) topo[--wr] = u0;
                if (t != 6) {
                    if (u1 >= 0 && --od_ptr[u1] == 0) topo[--wr] = u1;
                    if (t == 7) {
                        int u2 = g.in2 - origGateBase;
                        if (u2 >= 0 && --od_ptr[u2] == 0) topo[--wr] = u2;
                    }
                }
            }
            const int* tp_ptr = topo.data();
            #pragma omp parallel for schedule(static)
            for (int ti = 0; ti < G; ti++) {
                tpg_ptr[ti] = pg_ptr[tp_ptr[ti]];
            }
        } else {
            std::memset(outdeg.data(), 0, (size_t)G * sizeof(int));
            for (int k = 0; k < G; k++) {
                uint8_t t = ctype[k];
                int x0 = cin0[k];
                int u0 = x0 - origGateBase;
                if (u0 >= 0) outdeg[u0]++;
                if (t != 6) {
                    int x1 = cin1[k];
                    if (x0 == x1) same_in_cnt++;
                    int u1 = x1 - origGateBase;
                    if (u1 >= 0) outdeg[u1]++;
                    if (t == 7) {
                        int u2 = cin2[k] - origGateBase;
                        if (u2 >= 0) outdeg[u2]++;
                    }
                }
            }
            int wr = G;
            for (int k = 0; k < G; k++) {
                if (outdeg[k] == 0) topo[--wr] = k;
            }
            int rd = G;
            while (rd > wr) {
                int k = topo[--rd];
                uint8_t t = ctype[k];
                int u0 = cin0[k] - origGateBase;
                if (u0 >= 0 && --outdeg[u0] == 0) topo[--wr] = u0;
                if (t != 6) {
                    int u1 = cin1[k] - origGateBase;
                    if (u1 >= 0 && --outdeg[u1] == 0) topo[--wr] = u1;
                    if (t == 7) {
                        int u2 = cin2[k] - origGateBase;
                        if (u2 >= 0 && --outdeg[u2] == 0) topo[--wr] = u2;
                    }
                }
            }
        }
    }

    // 2. O(G) Tuple-Hashed Structural Register-File Detection
    RegFilePlan rf;
    std::vector<int>& rf_pseudo_node_of_sig = ws.rf_pseudo_node_of_sig;
    std::vector<uint8_t>& rf_orig_live = ws.rf_orig_live;
    int numRfPseudoInputs = 0;
    std::vector<int> rf_extra_sink_sigs;

    if (F >= 4096 && G >= 10000) {
        int cur0 = c.d[0], p_cnt = 0;
        while (cur0 >= origGateBase && ctype[cur0 - origGateBase] == 7 && p_cnt <= 64) {
            cur0 = cin1[cur0 - origGateBase];
            p_cnt++;
        }
        if (cur0 == 2 + I && p_cnt >= 4) {
            int P = p_cnt;
            std::vector<int> s0(P);
            cur0 = c.d[0];
            for (int p = P - 1; p >= 0; p--) {
                s0[p] = cin0[cur0 - origGateBase];
                cur0 = cin1[cur0 - origGateBase];
            }
            int W = 1;
            while (W < 4096) {
                int cw = c.d[W];
                bool ok = true;
                for (int p = P - 1; p >= 0; p--) {
                    if (cw < origGateBase || ctype[cw - origGateBase] != 7 || cin0[cw - origGateBase] != s0[p]) {
                        ok = false; break;
                    }
                    cw = cin1[cw - origGateBase];
                }
                if (!ok || cw != 2 + I + W) break;
                W++;
            }
            if ((W == 16 || W == 32 || W == 64) && (4096 % W) == 0) {
                int R = 4096 / W;
                int K = 0;
                while ((1 << K) < R) K++;
                if ((1 << K) == R && K >= 4 && K <= 8) {
                    bool chains_ok = true;
                    std::vector<int> reg_sels(R * P, -1);
                    std::vector<int> wdata_port(P * W, -1);
                    // 16-way lockstep pointer walk across 4096 write chains -> 16x L3 Memory-Level Parallelism!
                    for (int f0 = 0; f0 < 4096 && chains_ok; f0 += 16) {
                        int cur_arr[16];
                        for (int q = 0; q < 16; q++) cur_arr[q] = c.d[f0 + q];
                        for (int p = P - 1; p >= 0 && chains_ok; p--) {
                            for (int q = 0; q < 16; q++) {
                                int cur = cur_arr[q];
                                if (cur < origGateBase) { chains_ok = false; break; }
                                int gk = cur - origGateBase;
                                if (ctype[gk] != 7) { chains_ok = false; break; }
                                int f = f0 + q, r = f / W, b = f % W;
                                int sel = cin0[gk], wd = cin2[gk];
                                if (b == 0) reg_sels[r * P + p] = sel;
                                else if (sel != reg_sels[r * P + p]) { chains_ok = false; break; }
                                if (r == 0) wdata_port[p * W + b] = wd;
                                else if (wd != wdata_port[p * W + b]) { chains_ok = false; break; }
                                cur_arr[q] = cin1[gk];
                            }
                        }
                        for (int q = 0; q < 16 && chains_ok; q++) {
                            if (cur_arr[q] != 2 + I + f0 + q) chains_ok = false;
                        }
                    }

                    std::vector<int> port_we_orig(P, -1);
                    std::vector<std::vector<int>> port_addr_orig(P, std::vector<int>(K, -1));
                    if (chains_ok) {
                        for (int p = 0; p < P && chains_ok; p++) {
                            int sr0 = reg_sels[0 * P + p], sr1 = reg_sels[1 * P + p];
                            if (sr0 < origGateBase || sr1 < origGateBase ||
                                ctype[sr0 - origGateBase] != 0 || ctype[sr1 - origGateBase] != 0) {
                                chains_ok = false; break;
                            }
                            int k0 = sr0 - origGateBase, k1 = sr1 - origGateBase;
                            int we = -1, dec0 = -1;
                            if (cin1[k0] == cin1[k1] || cin1[k0] == cin0[k1]) { we = cin1[k0]; dec0 = cin0[k0]; }
                            else if (cin0[k0] == cin1[k1] || cin0[k0] == cin0[k1]) { we = cin0[k0]; dec0 = cin1[k0]; }
                            if (we < 0) { chains_ok = false; break; }
                            port_we_orig[p] = we;

                            std::vector<int> abits;
                            int cur = dec0;
                            while (cur >= origGateBase && ctype[cur - origGateBase] == 0 && (int)abits.size() < K - 1) {
                                int gk = cur - origGateBase;
                                int x = cin0[gk], y = cin1[gk];
                                if (y >= origGateBase && ctype[y - origGateBase] == 6) { abits.push_back(cin0[y - origGateBase]); cur = x; }
                                else if (x >= origGateBase && ctype[x - origGateBase] == 6) { abits.push_back(cin0[x - origGateBase]); cur = y; }
                                else break;
                            }
                            if (cur >= origGateBase && ctype[cur - origGateBase] == 6) abits.push_back(cin0[cur - origGateBase]);
                            std::reverse(abits.begin(), abits.end());
                            if ((int)abits.size() != K) { chains_ok = false; break; }
                            port_addr_orig[p] = abits;

                            for (int r = 0; r < R && chains_ok; r++) {
                                int sr = reg_sels[r * P + p];
                                if (sr < origGateBase || ctype[sr - origGateBase] != 0) { chains_ok = false; break; }
                                int gkr = sr - origGateBase;
                                int dec_r = (cin1[gkr] == we) ? cin0[gkr] : ((cin0[gkr] == we) ? cin1[gkr] : -1);
                                if (dec_r < 0) { chains_ok = false; break; }
                                int cr = dec_r;
                                for (int bit = K - 1; bit >= 1; bit--) {
                                    if (cr < origGateBase || ctype[cr - origGateBase] != 0) { chains_ok = false; break; }
                                    int g2 = cr - origGateBase;
                                    int x = cin0[g2], y = cin1[g2];
                                    auto match_term = [&](int sig, int b_idx) -> bool {
                                        if ((r >> b_idx) & 1) return sig == abits[b_idx];
                                        return sig >= origGateBase && ctype[sig - origGateBase] == 6 &&
                                               cin0[sig - origGateBase] == abits[b_idx];
                                    };
                                    if (match_term(y, bit)) cr = x;
                                    else if (match_term(x, bit)) cr = y;
                                    else { chains_ok = false; break; }
                                }
                                if (!chains_ok) break;
                                if (r & 1) {
                                    if (cr != abits[0]) chains_ok = false;
                                } else {
                                    if (!(cr >= origGateBase && ctype[cr - origGateBase] == 6 &&
                                          cin0[cr - origGateBase] == abits[0])) chains_ok = false;
                                }
                            }
                        }
                    }

                    if (chains_ok) {
                        rf.active = true;
                        rf.R = R; rf.W = W; rf.P = P; rf.K = K;

                        // O(1) Tuple-ID table for select-signal sequences: eliminates 2M pointer chases!
                        struct TupleNode { int parent_tid; int s_sig; int h; };
                        std::vector<TupleNode> tuples;
                        tuples.push_back({-1, -1, 0}); // tid 0 = empty tuple (h=0)
                        constexpr int TMOD = 1 << 14;
                        std::vector<uint64_t> tkey(TMOD, ~0ULL);
                        std::vector<int> tval(TMOD, -1);
                        auto get_tuple_id = [&](int ptid, int s_sig) -> int {
                            uint64_t k = ((uint64_t)(uint32_t)ptid << 32) | (uint32_t)s_sig;
                            uint32_t idx = (uint32_t)((k * 0x9E3779B97F4A7C15ULL) >> 50) & (TMOD - 1);
                            while (tkey[idx] != k && tkey[idx] != ~0ULL) idx = (idx + 1) & (TMOD - 1);
                            if (tkey[idx] == ~0ULL) {
                                int nid = (int)tuples.size();
                                tuples.push_back({ptid, s_sig, tuples[ptid].h + 1});
                                tkey[idx] = k;
                                tval[idx] = nid;
                                return nid;
                            }
                            return tval[idx];
                        };
                        auto unpack_tuple = [&](int tid, int out_sels[10]) {
                            int h = tuples[tid].h;
                            int cur = tid;
                            for (int lv = h - 1; lv >= 0; lv--) {
                                out_sels[lv] = tuples[cur].s_sig;
                                cur = tuples[cur].parent_tid;
                            }
                        };

                        // Compact 8-byte SubNode! (4 MB instead of 12 MB!)
                        struct SubNode { int8_t h; uint8_t bit; int16_t r_base; int32_t tid; };
                        ws.rf_sub_raw.resize(origN);
                        SubNode* sub = reinterpret_cast<SubNode*>(ws.rf_sub_raw.data());
                        const SubNode init_sn{-1, 0, 0, -1};
                        std::fill(sub, sub + origN, init_sn);
                        for (int r = 0; r < R; r++) {
                            for (int b = 0; b < W; b++) {
                                sub[2 + I + r * W + b] = {0, (uint8_t)b, (int16_t)r, 0};
                            }
                        }
                        for (int ti = 0; ti < G; ti++) {
                            uint8_t gt; int k, s_sig, a, b;
                            if (use_packed_gates) {
                                const PackedGate g = tpg_ptr[ti];
                                gt = (uint8_t)(g.kt >> 28);
                                if (gt != 7) continue;
                                k = (int)(g.kt & 0x0FFFFFFFu);
                                s_sig = g.in0; a = g.in1; b = g.in2;
                            } else {
                                k = topo[ti];
                                if (ctype[k] != 7) continue;
                                s_sig = cin0[k]; a = cin1[k]; b = cin2[k];
                            }
                            if (s_sig < origGateBase && sub[a].h >= 0 && sub[a].tid == sub[b].tid && sub[a].bit == sub[b].bit) {
                                int h = sub[a].h + 1;
                                if (sub[b].r_base == sub[a].r_base + (1 << (h - 1)) && (sub[a].r_base & ((1 << h) - 1)) == 0) {
                                    sub[origGateBase + k] = {(int8_t)h, sub[a].bit, sub[a].r_base, get_tuple_id(sub[a].tid, s_sig)};
                                }
                            }
                        }

                        const int min_cut_h = (W >= 32) ? K : std::max(6, K - 1);
                        rf_orig_live.assign(origN, 0);
                        for (int p = 0; p < P; p++) {
                            rf_orig_live[port_we_orig[p]] = 1;
                            for (int b = 0; b < K; b++) rf_orig_live[port_addr_orig[p][b]] = 1;
                        }
                        for (int x : wdata_port) rf_orig_live[x] = 1;
                        for (int f = 4096; f < F; f++) rf_orig_live[c.d[f]] = 1;
                        for (int o : c.out) rf_orig_live[o] = 1;

                        rf_pseudo_node_of_sig.assign(origN, -1);
                        std::vector<int> replaced_sigs;
                        for (int i = (int)topo.size() - 1; i >= 0; i--) {
                            uint8_t t; int k, i0, i1, i2;
                            if (use_packed_gates) {
                                const PackedGate g = tpg_ptr[i];
                                k = (int)(g.kt & 0x0FFFFFFFu);
                                int sig = origGateBase + k;
                                if (!rf_orig_live[sig]) continue;
                                if (sub[sig].h >= min_cut_h) {
                                    replaced_sigs.push_back(sig);
                                    int sels[10];
                                    unpack_tuple(sub[sig].tid, sels);
                                    for (int lv = 0; lv < sub[sig].h; lv++) rf_orig_live[sels[lv]] = 1;
                                    continue;
                                }
                                t = (uint8_t)(g.kt >> 28);
                                i0 = g.in0; i1 = g.in1; i2 = g.in2;
                            } else {
                                k = topo[i];
                                int sig = origGateBase + k;
                                if (!rf_orig_live[sig]) continue;
                                if (sub[sig].h >= min_cut_h) {
                                    replaced_sigs.push_back(sig);
                                    int sels[10];
                                    unpack_tuple(sub[sig].tid, sels);
                                    for (int lv = 0; lv < sub[sig].h; lv++) rf_orig_live[sels[lv]] = 1;
                                    continue;
                                }
                                t = ctype[k]; i0 = cin0[k]; i1 = cin1[k]; i2 = cin2[k];
                            }
                            rf_orig_live[i0] = 1;
                            if (t != 6) rf_orig_live[i1] = 1;
                            if (t == 7) rf_orig_live[i2] = 1;
                        }

                        rf.reg_has_direct_ff.assign(R, 0);
                        rf.reg_direct_mask.assign(R, 0ULL);
                        for (int f = 0; f < 4096; f++) {
                            if (rf_orig_live[2 + I + f]) {
                                rf.reg_has_direct_ff[f / W] = 1;
                                rf.reg_direct_mask[f / W] |= (1ULL << (f % W));
                            }
                        }

                        struct Item { int h, tid, r_base, bit, sig; };
                        std::vector<Item> items;
                        items.reserve(replaced_sigs.size());
                        for (int sig : replaced_sigs) {
                            items.push_back({sub[sig].h, sub[sig].tid, sub[sig].r_base, sub[sig].bit, sig});
                        }
                        std::sort(items.begin(), items.end(), [](const Item& x, const Item& y) {
                            if (x.h != y.h) return x.h > y.h;
                            if (x.tid != y.tid) return x.tid < y.tid;
                            if (x.r_base != y.r_base) return x.r_base < y.r_base;
                            return x.bit < y.bit;
                        });

                        auto find_or_add_bank = [&](int h, int tid) -> int {
                            int sels_orig[10], mapped[10];
                            unpack_tuple(tid, sels_orig);
                            for (int lv = 0; lv < h; lv++) {
                                int ss = sels_orig[lv];
                                mapped[lv] = (ss < 2) ? ss : (PI_SLOT_BASE + (ss - 2));
                            }
                            for (size_t bi = 0; bi < rf.addr_banks.size(); bi++) {
                                if (rf.addr_banks[bi].h >= h) {
                                    bool prefix_ok = true;
                                    for (int lv = 0; lv < h; lv++) {
                                        if (rf.addr_banks[bi].sel_slots[lv] != mapped[lv]) { prefix_ok = false; break; }
                                    }
                                    if (prefix_ok) return (int)bi;
                                }
                            }
                            RfAddrBank bk{};
                            bk.h = h;
                            for (int lv = 0; lv < h; lv++) bk.sel_slots[lv] = mapped[lv];
                            rf.addr_banks.push_back(bk);
                            return (int)rf.addr_banks.size() - 1;
                        };

                        const int pseudoNodeBase = 1 + I + F;
                        const int pseudoSlotBase = PI_SLOT_BASE + I + F;
                        size_t idx = 0;
                        while (idx < items.size()) {
                            size_t nxt = idx + 1;
                            while (nxt < items.size() && items[nxt].tid == items[idx].tid && items[nxt].r_base == items[idx].r_base) nxt++;
                            RfReadGroup grp;
                            grp.h = items[idx].h;
                            grp.r_base = items[idx].r_base;
                            grp.addr_bank_id = find_or_add_bank(grp.h, items[idx].tid);

                            int present_cnt = 0, last_b = -1;
                            for (size_t q = idx; q < nxt; q++) {
                                if (items[q].bit != last_b) { present_cnt++; last_b = items[q].bit; }
                            }
                            if (present_cnt == W) {
                                grp.full_word = true;
                                grp.full_slot_base = pseudoSlotBase + numRfPseudoInputs;
                                int base_pnode = pseudoNodeBase + numRfPseudoInputs;
                                numRfPseudoInputs += W;
                                for (size_t q = idx; q < nxt; q++) {
                                    rf_pseudo_node_of_sig[items[q].sig] = base_pnode + items[q].bit;
                                }
                            } else {
                                grp.full_word = false;
                                int prev_b = -1, prev_pnode = -1;
                                for (size_t q = idx; q < nxt; q++) {
                                    if (items[q].bit != prev_b) {
                                        prev_b = items[q].bit;
                                        prev_pnode = pseudoNodeBase + numRfPseudoInputs;
                                        int pslot = pseudoSlotBase + numRfPseudoInputs;
                                        numRfPseudoInputs++;
                                        grp.bit_targets.push_back({prev_b, pslot});
                                    }
                                    rf_pseudo_node_of_sig[items[q].sig] = prev_pnode;
                                }
                            }
                            rf.read_groups.push_back(std::move(grp));
                            idx = nxt;
                        }

                        rf_extra_sink_sigs.reserve(P + P * K + P * W);
                        for (int p = 0; p < P; p++) rf_extra_sink_sigs.push_back(port_we_orig[p]);
                        for (int p = 0; p < P; p++) for (int b = 0; b < K; b++) rf_extra_sink_sigs.push_back(port_addr_orig[p][b]);
                        for (int x : wdata_port) rf_extra_sink_sigs.push_back(x);
                    }
                }
            }
        }
    }

    const int baseNode = 1 + I + F + numRfPseudoInputs;

    // 3. Single-Pass Fused Cut6 + Polarity-Aware Simplification + L2 CSE
    const bool run_cut_sweep = (!rf.active && (G <= 4096 || same_in_cnt >= 8000));
    const bool use_cse = (baseNode + G < (1 << 20)) && (run_cut_sweep || rf.active);

    std::vector<int>& sig_lit = ws.sig_lit;
    sig_lit.resize(origN);
    sig_lit[0] = 0;
    sig_lit[1] = 1;
    for (int i = 0; i < I; i++) sig_lit[2 + i] = (1 + i) << 1;
    for (int f = 0; f < F; f++) sig_lit[2 + I + f] = (1 + I + f) << 1;

    CseCache* cse = nullptr;
    if (use_cse) {
        cse = &ws.cse;
        cse->reset(rf.active ? (1u << 16) : (1u << 15), rf.active);
    }
    std::vector<SimpNode>& simp_nodes = ws.simp_nodes;
    simp_nodes.clear();
    simp_nodes.reserve(run_cut_sweep ? (G / 3 + 1024) : (rf.active ? (G / 2 + 1024) : G));

    std::vector<Cut6>& node_cuts = ws.node_cuts;
    CutCache* cut_cache = nullptr;
    if (run_cut_sweep) {
        node_cuts.clear();
        node_cuts.reserve(baseNode + G / 3 + 1024);
        node_cuts.resize(baseNode);
        node_cuts[0] = {0, {0,0,0,0,0,0}, 0ULL};
        for (int u = 1; u < baseNode; u++) node_cuts[u] = {1, {u,0,0,0,0,0}, CUT_VAR_TT[0]};
        cut_cache = &ws.cut_cache;
        for (auto& e : cut_cache->tab) e.used = 0;
    }

    auto add_node_raw = [&](OpKind op, int a, int b, int c_arg) -> int {
        if (use_cse) {
            uint64_t key = CseCache::pack((uint8_t)op, a, b, c_arg);
            int found = cse->find(key);
            if (found != -1) return found;
            int id = baseNode + (int)simp_nodes.size();
            simp_nodes.push_back({(uint8_t)op, a, b, c_arg});
            if (run_cut_sweep) node_cuts.push_back({1, {id,0,0,0,0,0}, CUT_VAR_TT[0]});
            int lit = id << 1;
            cse->insert(key, lit);
            return lit;
        } else {
            int id = baseNode + (int)simp_nodes.size();
            simp_nodes.push_back({(uint8_t)op, a, b, c_arg});
            return id << 1;
        }
    };

    auto attach_cut_to_node = [&](int lit, const Cut6& cur) -> int {
        int out_inv = lit & 1;
        int id = lit >> 1;
        if (id < baseNode) return lit;
        Cut6 ncut = cur;
        if (out_inv) ncut.tt = ~ncut.tt;
        node_cuts[id] = ncut;
        int cinv = (int)(ncut.tt & 1ULL);
        uint64_t canon_tt = cinv ? ~ncut.tt : ncut.tt;
        cut_cache->insert(ncut.n, ncut.vars, canon_tt, (id << 1) ^ cinv);
        return lit;
    };

    auto subst1 = [&](int l, int var_u, int val) -> int {
        if (run_cut_sweep) return l;
        int u = l >> 1, inv = l & 1;
        if (u == var_u) return val ^ inv;
        if (u < baseNode || (int)simp_nodes.size() - (u - baseNode) > 1024) return l;
        const SimpNode& nd = simp_nodes[u - baseNode];
        int res = -1;
        if (nd.op == OP_AND) {
            if (nd.a == var_u) res = val ? (nd.b << 1) : 0;
            else if (nd.b == var_u) res = val ? (nd.a << 1) : 0;
        } else if (nd.op == OP_OR) {
            if (nd.a == var_u) res = val ? 1 : (nd.b << 1);
            else if (nd.b == var_u) res = val ? 1 : (nd.a << 1);
        } else if (nd.op == OP_ANDN) {
            if (nd.a == var_u) res = val ? 0 : (nd.b << 1);
            else if (nd.b == var_u) res = val ? ((nd.a << 1) ^ 1) : 0;
        } else if (nd.op == OP_XOR) {
            if (nd.a == var_u) res = (nd.b << 1) ^ val;
            else if (nd.b == var_u) res = (nd.a << 1) ^ val;
        } else if (nd.op == OP_MUX0 || nd.op == OP_MUX1) {
            int b_inv = (nd.op == OP_MUX1) ? 1 : 0;
            if (nd.a == var_u) res = val ? ((nd.c << 1) ^ b_inv) : (nd.b << 1);
        }
        return (res == -1) ? l : (res ^ inv);
    };

    auto make_and = [&](int lx, int ly) -> int {
        for (int iter = 0; iter < 2; iter++) {
            if (lx == 0 || ly == 0) return 0;
            if (lx == 1) return ly;
            if (ly == 1) return lx;
            if (lx == ly) return lx;
            if ((lx ^ ly) == 1) return 0;
            int ly2 = subst1(ly, lx >> 1, (lx & 1) ^ 1);
            if (ly2 != ly) { ly = ly2; continue; }
            int lx2 = subst1(lx, ly >> 1, (ly & 1) ^ 1);
            if (lx2 != lx) { lx = lx2; continue; }
            break;
        }
        if (lx == 0 || ly == 0) return 0;
        if (lx == 1) return ly;
        if (ly == 1) return lx;
        if (lx == ly) return lx;
        if ((lx ^ ly) == 1) return 0;
        int u = lx >> 1, px = lx & 1;
        int v = ly >> 1, py = ly & 1;
        if (px == 0 && py == 0) {
            if (u > v) std::swap(u, v);
            return add_node_raw(OP_AND, u, v, 0);
        } else if (px == 1 && py == 0) {
            return add_node_raw(OP_ANDN, u, v, 0);
        } else if (px == 0 && py == 1) {
            return add_node_raw(OP_ANDN, v, u, 0);
        } else {
            if (u > v) std::swap(u, v);
            return add_node_raw(OP_OR, u, v, 0) ^ 1;
        }
    };

    auto make_xor = [&](int lx, int ly) -> int {
        int inv = (lx & 1) ^ (ly & 1);
        int u = lx >> 1, v = ly >> 1;
        if (u == 0) return (v << 1) ^ inv;
        if (v == 0) return (u << 1) ^ inv;
        if (u == v) return inv;
        if (!run_cut_sweep && v >= baseNode && (int)simp_nodes.size() - (v - baseNode) <= 1024 && simp_nodes[v - baseNode].op == OP_XOR) {
            const SimpNode& nv = simp_nodes[v - baseNode];
            if (nv.a == u) return (nv.b << 1) ^ inv;
            if (nv.b == u) return (nv.a << 1) ^ inv;
        }
        if (!run_cut_sweep && u >= baseNode && (int)simp_nodes.size() - (u - baseNode) <= 1024 && simp_nodes[u - baseNode].op == OP_XOR) {
            const SimpNode& nu = simp_nodes[u - baseNode];
            if (nu.a == v) return (nu.b << 1) ^ inv;
            if (nu.b == v) return (nu.a << 1) ^ inv;
        }
        if (u > v) std::swap(u, v);
        return add_node_raw(OP_XOR, u, v, 0) ^ inv;
    };

    auto make_mux = [&](int ls, int la, int lb) -> int {
        if (ls == 0) return la;
        if (ls == 1) return lb;
        int su = ls >> 1, sinv = ls & 1;
        la = subst1(la, su, sinv);
        lb = subst1(lb, su, sinv ^ 1);
        if (la == lb) return la;
        if ((la ^ lb) == 1) return make_xor(ls, la);
        if (la == 0) return make_and(ls, lb);
        if (la == 1) return make_and(ls, lb ^ 1) ^ 1;
        if (lb == 0) return make_and(ls ^ 1, la);
        if (lb == 1) return make_and(ls ^ 1, la ^ 1) ^ 1;
        if (ls & 1) { ls ^= 1; std::swap(la, lb); }
        int out_inv = la & 1;
        if (out_inv) { la ^= 1; lb ^= 1; }
        int s = ls >> 1, a = la >> 1, b = lb >> 1;
        return ((lb & 1) == 0 ? add_node_raw(OP_MUX0, s, a, b) : add_node_raw(OP_MUX1, s, a, b)) ^ out_inv;
    };

    for (int ti = 0; ti < G; ti++) {
        int k, x0, x1, x2; uint8_t t;
        if (use_packed_gates) {
            if (ti + 16 < G) {
                const PackedGate& pgf = tpg_ptr[ti + 16];
                __builtin_prefetch(&sig_lit[pgf.in0], 0, 0);
                if ((pgf.kt >> 28) != 6) __builtin_prefetch(&sig_lit[pgf.in1], 0, 0);
            }
            const PackedGate g = tpg_ptr[ti];
            k = (int)(g.kt & 0x0FFFFFFFu);
            t = (uint8_t)(g.kt >> 28);
            x0 = g.in0; x1 = g.in1; x2 = g.in2;
        } else {
            k = topo[ti];
            t = ctype[k];
            x0 = cin0[k]; x1 = cin1[k]; x2 = cin2[k];
        }
        int sig = origGateBase + k;
        if (rf.active) {
            if (!rf_orig_live[sig]) continue;
            if (rf_pseudo_node_of_sig[sig] != -1) {
                sig_lit[sig] = rf_pseudo_node_of_sig[sig] << 1;
                continue;
            }
        }
        if (t == 6) {
            sig_lit[sig] = sig_lit[x0] ^ 1;
            continue;
        }
        int lx = sig_lit[x0];
        int ly = sig_lit[x1];
        int lz = (t == 7) ? sig_lit[x2] : 0;

        if (!run_cut_sweep) {
            int res = 0;
            switch (t) {
                case 0: res = make_and(lx, ly); break;
                case 1: res = make_and(lx ^ 1, ly ^ 1) ^ 1; break;
                case 2: res = make_xor(lx, ly); break;
                case 3: res = make_and(lx, ly) ^ 1; break;
                case 4: res = make_and(lx ^ 1, ly ^ 1); break;
                case 5: res = make_xor(lx, ly) ^ 1; break;
                default: res = make_mux(lx, ly, lz); break;
            }
            sig_lit[sig] = res;
            continue;
        }

        int u0 = lx >> 1, u1 = ly >> 1, u2 = lz >> 1;
        const Cut6& c0 = node_cuts[u0];
        const Cut6& c1 = node_cuts[u1];
        int tmp_vars[6], u_vars[6];
        int un = merge_sorted_vars(c0.vars, c0.n, c1.vars, c1.n, tmp_vars, 6);
        if (t == 7 && un <= 6) {
            const Cut6& c2 = node_cuts[u2];
            un = merge_sorted_vars(tmp_vars, un, c2.vars, c2.n, u_vars, 6);
        } else if (un <= 6) {
            for (int i = 0; i < un; i++) u_vars[i] = tmp_vars[i];
        }

        if (un > 6) {
            int res = 0;
            switch (t) {
                case 0: res = make_and(lx, ly); break;
                case 1: res = make_and(lx ^ 1, ly ^ 1) ^ 1; break;
                case 2: res = make_xor(lx, ly); break;
                case 3: res = make_and(lx, ly) ^ 1; break;
                case 4: res = make_and(lx ^ 1, ly ^ 1); break;
                case 5: res = make_xor(lx, ly) ^ 1; break;
                default: res = make_mux(lx, ly, lz); break;
            }
            sig_lit[sig] = res;
            continue;
        }

        auto eval_tt = [&](int lit) -> uint64_t {
            int u = lit >> 1, inv = lit & 1;
            if (u == 0) return inv ? ~0ULL : 0ULL;
            uint64_t tt = stretch_cut(node_cuts[u], un, u_vars);
            return inv ? ~tt : tt;
        };
        uint64_t tt0 = eval_tt(lx);
        uint64_t tt1 = eval_tt(ly);
        Cut6 cur{};
        cur.n = (uint8_t)un;
        for (int i = 0; i < un; i++) cur.vars[i] = u_vars[i];
        switch (t) {
            case 0: cur.tt = tt0 & tt1; break;
            case 1: cur.tt = tt0 | tt1; break;
            case 2: cur.tt = tt0 ^ tt1; break;
            case 3: cur.tt = ~(tt0 & tt1); break;
            case 4: cur.tt = ~(tt0 | tt1); break;
            case 5: cur.tt = ~(tt0 ^ tt1); break;
            default: {
                uint64_t tt2 = eval_tt(lz);
                cur.tt = (~tt0 & tt1) | (tt0 & tt2);
                break;
            }
        }
        minimize_cut(cur);
        if (cur.n == 0) { sig_lit[sig] = (cur.tt & 1ULL) ? 1 : 0; continue; }
        if (cur.n == 1) {
            int inv = (cur.tt == ~CUT_VAR_TT[0]) ? 1 : 0;
            sig_lit[sig] = (cur.vars[0] << 1) | inv;
            continue;
        }
        int inv = (int)(cur.tt & 1ULL);
        uint64_t canon_tt = inv ? ~cur.tt : cur.tt;
        int found = cut_cache->find(cur.n, cur.vars, canon_tt);
        if (found != -1) { sig_lit[sig] = found ^ inv; continue; }

        if (cur.n == 2) {
            int l0 = cur.vars[0] << 1, l1 = cur.vars[1] << 1;
            uint8_t ct4 = (uint8_t)(canon_tt & 0xF);
            int res = 0;
            switch (ct4) {
                case 0x2: res = make_and(l0, l1 ^ 1); break;
                case 0x4: res = make_and(l0 ^ 1, l1); break;
                case 0x6: res = make_xor(l0, l1); break;
                case 0x8: res = make_and(l0, l1); break;
                case 0xE: res = make_and(l0 ^ 1, l1 ^ 1) ^ 1; break;
            }
            sig_lit[sig] = attach_cut_to_node(res ^ inv, cur);
            continue;
        }
        if (cur.n == 3 && t == 7) {
            uint8_t ct8 = (uint8_t)(canon_tt & 0xFF);
            const Synth3Plan& pl = G_SYNTH3.plan[ct8];
            if (pl.cost == 2) {
                int vlits[4] = {cur.vars[0] << 1, cur.vars[1] << 1, cur.vars[2] << 1, 0};
                int g1_a = vlits[pl.a1 >> 1] ^ (pl.a1 & 1);
                int g1_b = vlits[pl.b1 >> 1] ^ (pl.b1 & 1);
                vlits[3] = (pl.op1 == 0) ? make_and(g1_a, g1_b) : make_xor(g1_a, g1_b);
                int g2_a = vlits[pl.a2 >> 1] ^ (pl.a2 & 1);
                int g2_b = vlits[pl.b2 >> 1] ^ (pl.b2 & 1);
                int res = ((pl.op2 == 0) ? make_and(g2_a, g2_b) : make_xor(g2_a, g2_b)) ^ pl.out_inv ^ inv;
                sig_lit[sig] = attach_cut_to_node(res, cur);
                continue;
            }
        }

        int res = 0;
        switch (t) {
            case 0: res = make_and(lx, ly); break;
            case 1: res = make_and(lx ^ 1, ly ^ 1) ^ 1; break;
            case 2: res = make_xor(lx, ly); break;
            case 3: res = make_and(lx, ly) ^ 1; break;
            case 4: res = make_and(lx ^ 1, ly ^ 1); break;
            case 5: res = make_xor(lx, ly) ^ 1; break;
            default: res = make_mux(lx, ly, lz); break;
        }
        sig_lit[sig] = attach_cut_to_node(res, cur);
    }
    // Workspace arrays retained in G_WS (zero destructor / reallocation page faults!)

    // 4. Dead Code Elimination + Depth Analysis
    const int numSimp = (int)simp_nodes.size();
    std::vector<uint8_t>& live = ws.live;
    live.assign(numSimp, 0);
    std::vector<int>& ext_fanout = ws.ext_fanout;
    ext_fanout.assign(numSimp, 0);
    const int ff_start_idx = rf.active ? 4096 : 0;
    for (int f = ff_start_idx; f < F; f++) {
        int id = sig_lit[c.d[f]] >> 1;
        if (id >= baseNode) { live[id - baseNode] = 1; ext_fanout[id - baseNode]++; }
    }
    for (int j = 0; j < O; j++) {
        int id = sig_lit[c.out[j]] >> 1;
        if (id >= baseNode) { live[id - baseNode] = 1; ext_fanout[id - baseNode]++; }
    }
    for (int x : rf_extra_sink_sigs) {
        int id = sig_lit[x] >> 1;
        if (id >= baseNode) { live[id - baseNode] = 1; ext_fanout[id - baseNode]++; }
    }
    std::vector<int>& gate_fanout = ws.gate_fanout;
    gate_fanout.assign(numSimp, 0);
    for (int i = numSimp - 1; i >= 0; i--) {
        if (!live[i]) continue;
        const SimpNode& nd = simp_nodes[i];
        if (nd.a >= baseNode) { live[nd.a - baseNode] = 1; gate_fanout[nd.a - baseNode]++; }
        if (nd.b >= baseNode) { live[nd.b - baseNode] = 1; gate_fanout[nd.b - baseNode]++; }
        if (nd.op >= OP_MUX0 && nd.c >= baseNode) { live[nd.c - baseNode] = 1; gate_fanout[nd.c - baseNode]++; }
    }

    std::vector<int>& asap = ws.asap;
    asap.assign(baseNode + numSimp, 0);
    std::vector<int>& loc_weight = ws.outdeg;
    loc_weight.assign(baseNode + numSimp, 0);
    int max_depth = 0, xor_cnt = 0;
    for (int i = 0; i < numSimp; i++) {
        if (!live[i]) continue;
        const SimpNode& nd = simp_nodes[i];
        if (nd.op == OP_XOR) xor_cnt++;
        int dm = std::max(asap[nd.a], asap[nd.b]);
        auto cw = [&](int u) -> int {
            return (u < baseNode) ? 0 : ((gate_fanout[u - baseNode] >= 8) ? 1 : loc_weight[u]);
        };
        int wm = std::max(cw(nd.a), cw(nd.b));
        if (nd.op >= OP_MUX0) {
            dm = std::max(dm, asap[nd.c]);
            wm = std::max(wm, cw(nd.c));
        }
        asap[baseNode + i] = dm + 1;
        loc_weight[baseNode + i] = wm + 1;
        if (dm + 1 > max_depth) max_depth = dm + 1;
    }

    // 5. Fast Scheduling (Zero-AND-Hash Open-Addressed FA/HA Fusion + Zero-CSR 3-Color Iterative Super-DFS!)
    std::vector<int>& sched_old_idx = ws.sched_old_idx;
    sched_old_idx.clear();
    sched_old_idx.reserve(numSimp);
    const bool is_deep_ribbon = (max_depth > 20000);

    if (is_deep_ribbon) {
        std::vector<int>& min_cons_lvl = topo;
        min_cons_lvl.assign(numSimp, 1000000000);
        int* level_ptr = asap.data() + baseNode;

        for (int i = numSimp - 1; i >= 0; i--) {
            if (!live[i]) continue;
            if (min_cons_lvl[i] < 1000000000 && min_cons_lvl[i] - 1 > level_ptr[i]) {
                level_ptr[i] = min_cons_lvl[i] - 1;
            }
            const SimpNode& nd = simp_nodes[i];
            int lv = level_ptr[i];
            if (nd.a >= baseNode) min_cons_lvl[nd.a - baseNode] = std::min(min_cons_lvl[nd.a - baseNode], lv);
            if (nd.b >= baseNode) min_cons_lvl[nd.b - baseNode] = std::min(min_cons_lvl[nd.b - baseNode], lv);
            if (nd.op >= OP_MUX0 && nd.c >= baseNode) min_cons_lvl[nd.c - baseNode] = std::min(min_cons_lvl[nd.c - baseNode], lv);
        }

        std::vector<uint8_t>& su_need = vis;
        su_need.assign(numSimp, 1);
        for (int i = 0; i < numSimp; i++) {
            if (!live[i]) continue;
            if (gate_fanout[i] == 1 && ext_fanout[i] == 0) live[i] = 2;
            const SimpNode& nd = simp_nodes[i];
            int w[3], nw = 0;
            if (nd.a >= baseNode && live[nd.a - baseNode] == 2) w[nw++] = su_need[nd.a - baseNode];
            if (nd.b >= baseNode && nd.b != nd.a && live[nd.b - baseNode] == 2) w[nw++] = su_need[nd.b - baseNode];
            if (nd.op >= OP_MUX0 && nd.c >= baseNode && nd.c != nd.a && nd.c != nd.b && live[nd.c - baseNode] == 2) w[nw++] = su_need[nd.c - baseNode];
            if (nw == 1) su_need[i] = (uint8_t)std::max(1, w[0]);
            else if (nw == 2) {
                if (w[0] < w[1]) std::swap(w[0], w[1]);
                su_need[i] = (uint8_t)std::max(w[0], w[1] + 1);
            } else if (nw == 3) {
                if (w[0] < w[1]) std::swap(w[0], w[1]);
                if (w[1] < w[2]) std::swap(w[1], w[2]);
                if (w[0] < w[1]) std::swap(w[0], w[1]);
                su_need[i] = (uint8_t)std::max({w[0], w[1] + 1, w[2] + 2});
            }
        }

        // Bounded 32-level Slice-Deferral Postorder DFS:
        // If an anchor's earliest consumer lies in the SAME 32-level slice, defer it so its consumer pulls it directly into a YMM register!
        std::vector<int> cnt(max_depth + 2, 0);
        for (int i = 0; i < numSimp; i++) {
            if (live[i] == 1) {
                int sl_end = ((level_ptr[i] / 64) + 1) * 64 - 1;
                if (min_cons_lvl[i] <= sl_end) live[i] = 2; // safely pulled within <= 31 levels!
                else cnt[level_ptr[i] + 1]++;
            }
        }
        // Recompute Sethi-Ullman su_need including in-slice coalesced nodes (live == 2)!
        for (int i = 0; i < numSimp; i++) {
            if (!live[i]) continue;
            const SimpNode& nd = simp_nodes[i];
            int w[3], nw = 0;
            if (nd.a >= baseNode && live[nd.a - baseNode] == 2) w[nw++] = su_need[nd.a - baseNode];
            if (nd.b >= baseNode && nd.b != nd.a && live[nd.b - baseNode] == 2) w[nw++] = su_need[nd.b - baseNode];
            if (nd.op >= OP_MUX0 && nd.c >= baseNode && nd.c != nd.a && nd.c != nd.b && live[nd.c - baseNode] == 2) w[nw++] = su_need[nd.c - baseNode];
            if (nw == 0) su_need[i] = 1;
            else if (nw == 1) su_need[i] = (uint8_t)std::max(1, w[0]);
            else if (nw == 2) {
                if (w[0] < w[1]) std::swap(w[0], w[1]);
                su_need[i] = (uint8_t)std::min(250, std::max(w[0], w[1] + 1));
            } else {
                if (w[0] < w[1]) std::swap(w[0], w[1]);
                if (w[1] < w[2]) std::swap(w[1], w[2]);
                if (w[0] < w[1]) std::swap(w[0], w[1]);
                su_need[i] = (uint8_t)std::min(250, std::max({w[0], w[1] + 1, w[2] + 2}));
            }
        }
        for (int lv = 1; lv <= max_depth + 1; lv++) cnt[lv] += cnt[lv - 1];
        std::vector<int>& anchors = min_cons_lvl;
        anchors.resize(cnt[max_depth + 1]);
        for (int i = 0; i < numSimp; i++) if (live[i] == 1) anchors[cnt[level_ptr[i]]++] = i;

        std::vector<int>& stk = ws.stk;
        stk.clear();
        stk.reserve(512);
        for (int root : anchors) {
            if (live[root] == 3) continue;
            stk.push_back(root << 1);
            while (!stk.empty()) {
                int top = stk.back(), idx = top >> 1;
                if ((top & 1) == 0) {
                    if (live[idx] == 3) { stk.pop_back(); continue; }
                    stk.back() = (idx << 1) | 1;
                    const SimpNode& nd = simp_nodes[idx];
                    int ch[3], nc = 0;
                    if (nd.a >= baseNode) { int c0 = nd.a - baseNode; if (live[c0] == 2) ch[nc++] = c0; }
                    if (nd.b >= baseNode && nd.b != nd.a) { int c1 = nd.b - baseNode; if (live[c1] == 2) ch[nc++] = c1; }
                    if (nd.op >= OP_MUX0 && nd.c >= baseNode && nd.c != nd.a && nd.c != nd.b) {
                        int c2 = nd.c - baseNode;
                        if (live[c2] == 2) ch[nc++] = c2;
                    }
                    if (nc == 2 && su_need[ch[0]] > su_need[ch[1]]) std::swap(ch[0], ch[1]);
                    else if (nc == 3) {
                        if (su_need[ch[0]] > su_need[ch[1]]) std::swap(ch[0], ch[1]);
                        if (su_need[ch[1]] > su_need[ch[2]]) std::swap(ch[1], ch[2]);
                        if (su_need[ch[0]] > su_need[ch[1]]) std::swap(ch[0], ch[1]);
                    }
                    for (int j = 0; j < nc; j++) stk.push_back(ch[j] << 1);
                } else {
                    live[idx] = 3;
                    sched_old_idx.push_back(idx);
                    stk.pop_back();
                }
            }
        }
    } else {
        // Cache-local max-operand-indexed XOR list (zero hashing! b = max(u,v) has fanout ~2 -> list length 1 & spatial locality with i!)
        std::vector<uint64_t>& xkey = ws.xkey;
        std::vector<int>& xval = ws.xval;
        std::vector<int>& xhead = ws.next_ref;
        std::vector<int>& xnext = ws.last_use_global;
        if (xor_cnt > 0) {
            xhead.assign(baseNode + numSimp, -1);
            if ((int)xnext.size() < numSimp) xnext.resize(numSimp);
            int* xh = xhead.data();
            int* xn = xnext.data();
            for (int i = numSimp - 1; i >= 0; i--) { // reverse order so earliest duplicate XOR stays at head!
                if (!live[i] || simp_nodes[i].op != OP_XOR) continue;
                int b = simp_nodes[i].b;
                xn[i] = xh[b];
                xh[b] = i;
            }
        }
        auto find_xor = [&](int u, int v) -> int {
            if (xor_cnt == 0) return -1;
            if (u > v) std::swap(u, v);
            const int* xn = xnext.data();
            for (int cur = xhead[v]; cur != -1; cur = xn[cur]) {
                if (simp_nodes[cur].a == u) return cur;
            }
            return -1;
        };

        using FaExtras = CompilerWorkspace::FaExtras;
        std::vector<int>& cell_owner = ws.cell_owner;
        cell_owner.assign(numSimp, -1);
        std::vector<FaExtras>& fa_ext = ws.fa_ext;
        fa_ext.clear();
        std::vector<int>& fa_ext_id = ws.fa_ext_id;
        fa_ext_id.assign(numSimp, -1);
        std::vector<uint8_t>& claimed = ws.claimed;
        claimed.assign(numSimp, 0);

        for (int i = 0; i < numSimp; i++) {
            if (!live[i] || claimed[i]) continue;
            const SimpNode& nd = simp_nodes[i];
            if (nd.op != OP_OR || nd.a < baseNode || nd.b < baseNode) continue;
            int g1 = nd.a - baseNode, g2 = nd.b - baseNode;
            if (claimed[g1] || claimed[g2]) continue;
            if (simp_nodes[g1].op != OP_AND || simp_nodes[g2].op != OP_AND) continue;

            for (int sw = 0; sw < 2; sw++) {
                int ab = sw ? g2 : g1, tc = sw ? g1 : g2;
                int a = simp_nodes[ab].a, b = simp_nodes[ab].b;
                int t_idx = find_xor(a, b);
                if (t_idx < 0 || claimed[t_idx] || !live[t_idx]) continue;
                int t_node = baseNode + t_idx;
                int x1 = simp_nodes[tc].a, x2 = simp_nodes[tc].b;
                int cin = (x1 == t_node) ? x2 : ((x2 == t_node) ? x1 : -1);
                if (cin < 0 || cin == t_node || cin == baseNode + ab) continue;
                int s_idx = find_xor(t_node, cin);
                if (s_idx < 0 || claimed[s_idx] || !live[s_idx] || s_idx == i) continue;

                bool keep_t  = (gate_fanout[t_idx] > 2 || ext_fanout[t_idx] > 0);
                bool keep_ab = (gate_fanout[ab] > 1    || ext_fanout[ab] > 0);
                bool keep_tc = (gate_fanout[tc] > 1    || ext_fanout[tc] > 0);


                claimed[ab] = claimed[tc] = claimed[t_idx] = claimed[s_idx] = claimed[i] = 1;
                simp_nodes[s_idx] = {OP_FA, a, b, cin};
                simp_nodes[i] = {OP_COUT, baseNode + s_idx, 0, 0};
                cell_owner[s_idx] = s_idx;
                cell_owner[i] = s_idx;

                int sav_t = -1, sav_ab = -1, sav_tc = -1;
                if (keep_t)  { simp_nodes[t_idx] = {OP_FA_T,  baseNode + s_idx, 0, 0}; cell_owner[t_idx] = s_idx; sav_t = t_idx; }
                else         { live[t_idx] = 0; }
                if (keep_ab) { simp_nodes[ab]    = {OP_FA_AB, baseNode + s_idx, 0, 0}; cell_owner[ab]    = s_idx; sav_ab = ab; }
                else         { live[ab] = 0; }
                if (keep_tc) { simp_nodes[tc]    = {OP_FA_TC, baseNode + s_idx, 0, 0}; cell_owner[tc]    = s_idx; sav_tc = tc; }
                else         { live[tc] = 0; }

                fa_ext_id[s_idx] = (int)fa_ext.size();
                fa_ext.push_back({i, sav_t, sav_ab, sav_tc, t_idx, ab, tc});
                break;
            }
        }
        if (xor_cnt > 0) {
            for (int c_idx = 0; c_idx < numSimp; c_idx++) {
                if (!live[c_idx] || claimed[c_idx] || simp_nodes[c_idx].op != OP_AND) continue;
                int a = simp_nodes[c_idx].a, b = simp_nodes[c_idx].b;
                int x_idx = find_xor(a, b);
                if (x_idx >= 0 && live[x_idx] && !claimed[x_idx] && x_idx != c_idx) {
                    claimed[x_idx] = claimed[c_idx] = 1;
                    simp_nodes[x_idx] = {OP_HA, a, b, 0};
                    simp_nodes[c_idx] = {OP_COUT, baseNode + x_idx, 0, 0};
                    cell_owner[x_idx] = x_idx;
                    cell_owner[c_idx] = x_idx;
                    fa_ext_id[x_idx] = (int)fa_ext.size();
                    fa_ext.push_back({c_idx, -1, -1, -1, -1, -1, -1});
                }
            }
        }
        for (int i = 0; i < numSimp; i++) {
            if (live[i] && cell_owner[i] == -1) cell_owner[i] = i;
        }

        // Compact Arena-Backed Multiplier Macro Recognition (only runs when FAs >= 64!)
        struct MulMacro {
            int W;
            int A[32], B[32];
            int pp_off;   // offset into mul_arena of W*W pp_idx
            int cell_off; // offset into mul_arena of W*W cell_idx
        };
        std::vector<MulMacro> muls;
        std::vector<int> mul_arena;
        std::vector<int>& node_mul_id = ws.node_mul_id;
        node_mul_id.assign(numSimp, -1);

        if (!rf.active && fa_ext.size() >= 64) {
            mul_arena.reserve(fa_ext.size() * 3);
            std::vector<int>& cell_of_cout_node = ws.cell_of_cout_node;
            cell_of_cout_node.assign(baseNode + numSimp, -1);
            std::vector<int>& next_by_cin = ws.next_by_cin;
            next_by_cin.assign(numSimp, -1);
            std::vector<uint8_t>& has_prev_cin = ws.has_prev_cin;
            has_prev_cin.assign(numSimp, 0);
            for (int i = 0; i < numSimp; i++) {
                if (!live[i] || cell_owner[i] != i) continue;
                if (simp_nodes[i].op == OP_FA || simp_nodes[i].op == OP_HA) {
                    cell_of_cout_node[baseNode + fa_ext[fa_ext_id[i]].cout_idx] = i;
                }
            }
            for (int i = 0; i < numSimp; i++) {
                if (!live[i] || cell_owner[i] != i) continue;
                const SimpNode& nd = simp_nodes[i];
                if (nd.op == OP_FA && cell_of_cout_node[nd.c] != -1) {
                    int prev = cell_of_cout_node[nd.c];
                    if (next_by_cin[prev] == -1) { next_by_cin[prev] = i; has_prev_cin[i] = 1; }
                }
            }
            for (int i = 0; i < numSimp; i++) {
                if (!live[i] || cell_owner[i] != i || simp_nodes[i].op != OP_HA) continue;
                int a = simp_nodes[i].a, b = simp_nodes[i].b;
                int prev = (cell_of_cout_node[a] != -1) ? cell_of_cout_node[a] :
                           ((cell_of_cout_node[b] != -1) ? cell_of_cout_node[b] : -1);
                if (prev != -1 && simp_nodes[prev].op == OP_FA && next_by_cin[prev] == -1) {
                    next_by_cin[prev] = i; has_prev_cin[i] = 1;
                }
            }

            struct RcaChain { int cells[32]; int len; };
            std::vector<RcaChain> rcas;
            std::vector<int>& rca_by_in0_ha = ws.rca_by_in0_ha;
            rca_by_in0_ha.assign(baseNode + numSimp, -1);
            for (int i = 0; i < numSimp; i++) {
                if (!live[i] || cell_owner[i] != i || has_prev_cin[i] || simp_nodes[i].op != OP_HA) continue;
                int cur = i, len = 0, tmp[33];
                while (cur != -1 && len <= 32) { tmp[len++] = cur; cur = next_by_cin[cur]; }
                // Only macro-pack 16x16 and 32x32 systolic multipliers (8x8 is faster as fine-grained FA cells!)
                if (len == 8 || len == 16 || len == 32) {
                    RcaChain rc{}; rc.len = len;
                    for (int b = 0; b < len; b++) rc.cells[b] = tmp[b];
                    int rid = (int)rcas.size();
                    rcas.push_back(rc);
                    rca_by_in0_ha[simp_nodes[i].a] = rid;
                    rca_by_in0_ha[simp_nodes[i].b] = rid;
                }
            }
            std::vector<uint8_t>& cand_ab0 = ws.has_sup_consumer;
            std::vector<int>& ahead = ws.next_ref;
            std::vector<int>& anext = ws.last_use_global;
            if (!rcas.empty()) {
                cand_ab0.assign(baseNode + numSimp, 0);
                auto mark_cand = [&](int u) {
                    if (!cand_ab0[u]) { cand_ab0[u] = 1; ahead[u] = -1; }
                };
                if ((int)ahead.size() < baseNode + numSimp) ahead.resize(baseNode + numSimp);
                if ((int)anext.size() < numSimp) anext.resize(numSimp);
                for (const auto& rc : rcas) {
                    const SimpNode& c0 = simp_nodes[rc.cells[0]];
                    if (c0.a >= baseNode && simp_nodes[c0.a - baseNode].op == OP_AND) {
                        mark_cand(simp_nodes[c0.a - baseNode].a);
                        mark_cand(simp_nodes[c0.a - baseNode].b);
                    }
                    if (c0.b >= baseNode && simp_nodes[c0.b - baseNode].op == OP_AND) {
                        mark_cand(simp_nodes[c0.b - baseNode].a);
                        mark_cand(simp_nodes[c0.b - baseNode].b);
                    }
                }
                for (int i = numSimp - 1; i >= 0; i--) {
                    if (!live[i] || cell_owner[i] != i || simp_nodes[i].op != OP_AND) continue;
                    int a = simp_nodes[i].a, b = simp_nodes[i].b;
                    if (!cand_ab0[a] || !cand_ab0[b]) continue;
                    anext[i] = ahead[b];
                    ahead[b] = i;
                }
            }
            auto find_and = [&](int u, int v) -> int {
                if (rcas.empty()) return -1;
                if (u > v) std::swap(u, v);
                if (!cand_ab0[u] || !cand_ab0[v]) return -1;
                for (int cur = ahead[v]; cur != -1; cur = anext[cur]) {
                    if (simp_nodes[cur].a == u) return cur;
                }
                return -1;
            };

            auto is_and_node = [&](int u, int& in_x, int& in_y) -> bool {
                if (u < baseNode) return false;
                int idx = u - baseNode;
                if (cell_owner[idx] != idx || simp_nodes[idx].op != OP_AND) return false;
                in_x = simp_nodes[idx].a; in_y = simp_nodes[idx].b;
                return true;
            };

            int tmp_pp[1024], tmp_cell[1024];
            for (size_t ri = 0; ri < rcas.size(); ri++) {
                const RcaChain& ch1 = rcas[ri];
                if (node_mul_id[ch1.cells[0]] != -1) continue;
                const int Wm = ch1.len;
                const SimpNode& cmsb = simp_nodes[ch1.cells[Wm - 1]];
                if (cmsb.op != OP_HA) continue;
                int prev_cout = baseNode + fa_ext[fa_ext_id[ch1.cells[Wm - 2]]].cout_idx;
                int pp_msb = (cmsb.a == prev_cout) ? cmsb.b : ((cmsb.b == prev_cout) ? cmsb.a : -1);
                int mx, my;
                if (pp_msb < 0 || !is_and_node(pp_msb, mx, my)) continue;

                int cand_b1[2] = {mx, my};
                for (int tb = 0; tb < 2; tb++) {
                    int B1 = cand_b1[tb];
                    MulMacro mm{};
                    mm.W = Wm;
                    mm.B[1] = B1;
                    mm.A[Wm - 1] = cand_b1[1 - tb];
                    tmp_pp[1 * Wm + (Wm - 1)] = pp_msb - baseNode;
                    bool ok = true; int B0 = -1;
                    for (int b = 0; b < Wm - 1 && ok; b++) {
                        const SimpNode& cl = simp_nodes[ch1.cells[b]];
                        int ax, ay, bx, by;
                        if (!is_and_node(cl.a, ax, ay) || !is_and_node(cl.b, bx, by)) { ok = false; break; }
                        int u_b1 = -1, u_b0 = -1, x1 = -1, y1 = -1;
                        if (bx == B1 || by == B1) { u_b1 = cl.b; x1 = bx; y1 = by; u_b0 = cl.a; }
                        else if (ax == B1 || ay == B1) { u_b1 = cl.a; x1 = ax; y1 = ay; u_b0 = cl.b; }
                        else { ok = false; break; }
                        mm.A[b] = (x1 == B1) ? y1 : x1;
                        tmp_pp[1 * Wm + b] = u_b1 - baseNode;
                        tmp_pp[0 * Wm + (b + 1)] = u_b0 - baseNode;
                    }
                    if (!ok) continue;
                    for (int b = 0; b < Wm - 1 && ok; b++) {
                        const SimpNode& pnd = simp_nodes[tmp_pp[b + 1]];
                        int other = (pnd.a == mm.A[b + 1]) ? pnd.b : ((pnd.b == mm.A[b + 1]) ? pnd.a : -1);
                        if (other < 0) { ok = false; break; }
                        if (b == 0) B0 = other; else if (other != B0) { ok = false; break; }
                    }
                    if (!ok) continue;
                    mm.B[0] = B0;
                    int pp00 = find_and(mm.A[0], B0);
                    if (pp00 < 0 || !live[pp00] || cell_owner[pp00] != pp00) continue;
                    tmp_pp[0] = pp00;
                    for (int b = 0; b < Wm; b++) tmp_cell[1 * Wm + b] = ch1.cells[b];

                    int prev_ri = (int)ri;
                    for (int r = 2; r < Wm && ok; r++) {
                        int prev_sum1 = baseNode + rcas[prev_ri].cells[1];
                        int nxt_ri = rca_by_in0_ha[prev_sum1];
                        if (nxt_ri < 0 || rcas[nxt_ri].len != Wm) { ok = false; break; }
                        const RcaChain& chr = rcas[nxt_ri];
                        const SimpNode& cl0 = simp_nodes[chr.cells[0]];
                        int pp0r = (cl0.a == prev_sum1) ? cl0.b : cl0.a;
                        int x0, y0;
                        if (!is_and_node(pp0r, x0, y0)) { ok = false; break; }
                        int Br = (x0 == mm.A[0]) ? y0 : ((y0 == mm.A[0]) ? x0 : -1);
                        if (Br < 0) { ok = false; break; }
                        mm.B[r] = Br;
                        tmp_pp[r * Wm + 0] = pp0r - baseNode;
                        tmp_cell[r * Wm + 0] = chr.cells[0];
                        for (int b = 1; b < Wm; b++) {
                            int exp_prev = (b < Wm - 1)
                                ? (baseNode + rcas[prev_ri].cells[b + 1])
                                : (baseNode + fa_ext[fa_ext_id[rcas[prev_ri].cells[Wm - 1]]].cout_idx);
                            const SimpNode& cl = simp_nodes[chr.cells[b]];
                            if (cl.op != OP_FA) { ok = false; break; }
                            int ppr = (cl.a == exp_prev) ? cl.b : ((cl.b == exp_prev) ? cl.a : -1);
                            int xr, yr;
                            if (ppr < 0 || !is_and_node(ppr, xr, yr)) { ok = false; break; }
                            if (!((xr == mm.A[b] && yr == Br) || (xr == Br && yr == mm.A[b]))) { ok = false; break; }
                            tmp_pp[r * Wm + b] = ppr - baseNode;
                            tmp_cell[r * Wm + b] = chr.cells[b];
                        }
                        if (!ok) break;
                        prev_ri = nxt_ri;
                    }
                    if (!ok) continue;

                    bool conflict = false;
                    for (int q = 0; q < Wm * Wm && !conflict; q++) if (node_mul_id[tmp_pp[q]] != -1) conflict = true;
                    for (int q = Wm; q < Wm * Wm && !conflict; q++) if (node_mul_id[tmp_cell[q]] != -1) conflict = true;
                    if (conflict) continue;

                    int mid = (int)muls.size();
                    for (int q = 0; q < Wm * Wm; q++) node_mul_id[tmp_pp[q]] = mid;
                    for (int q = Wm; q < Wm * Wm; q++) {
                        int ci = tmp_cell[q];
                        node_mul_id[ci] = mid;
                        const FaExtras& fe = fa_ext[fa_ext_id[ci]];
                        node_mul_id[fe.cout_idx] = mid;
                        if (fe.t_idx >= 0)  node_mul_id[fe.t_idx] = mid;
                        if (fe.ab_idx >= 0) node_mul_id[fe.ab_idx] = mid;
                        if (fe.tc_idx >= 0) node_mul_id[fe.tc_idx] = mid;
                    }
                    mm.pp_off = (int)mul_arena.size();
                    mul_arena.insert(mul_arena.end(), tmp_pp, tmp_pp + Wm * Wm);
                    mm.cell_off = (int)mul_arena.size();
                    mul_arena.insert(mul_arena.end(), tmp_cell, tmp_cell + Wm * Wm);
                    muls.push_back(mm);
                    break;
                }
            }
        }

        // Zero-CSR 3-Color Iterative Super-DFS (vis_sup: 0=unvisited, 1=on-stack -> detects cycles!, 2=emitted)!
        std::vector<uint8_t>& emitted_node = ws.emitted_node; emitted_node.assign(numSimp, 0);
        auto emit_cell = [&](int head_idx) {
            if (emitted_node[head_idx]) return;
            emitted_node[head_idx] = 1;
            sched_old_idx.push_back(head_idx);
            int eid = fa_ext_id[head_idx];
            if (eid >= 0) {
                const FaExtras& fe = fa_ext[eid];
                emitted_node[fe.cout_idx] = 1; sched_old_idx.push_back(fe.cout_idx);
                if (fe.t_idx >= 0)  { emitted_node[fe.t_idx] = 1;  sched_old_idx.push_back(fe.t_idx); }
                if (fe.ab_idx >= 0) { emitted_node[fe.ab_idx] = 1; sched_old_idx.push_back(fe.ab_idx); }
                if (fe.tc_idx >= 0) { emitted_node[fe.tc_idx] = 1; sched_old_idx.push_back(fe.tc_idx); }
            }
        };

        auto emit_mul_systolic = [&](int mid) {
            const MulMacro& mm = muls[mid];
            const int Wm = mm.W;
            const int* pp = &mul_arena[mm.pp_off];
            const int* cl = &mul_arena[mm.cell_off];
            emit_cell(pp[0]);
            constexpr int STRIP_H = 4;
            for (int r0 = 1; r0 < Wm; r0 += STRIP_H) {
                int r1 = std::min(Wm - 1, r0 + STRIP_H - 1);
                for (int w = 2 * r0; w <= 2 * r1 + (Wm - 1); w++) {
                    for (int r = r0; r <= r1; r++) {
                        int b = w - 2 * r;
                        if (b >= 0 && b < Wm) {
                            if (r == 1 && b + 1 < Wm) emit_cell(pp[b + 1]);
                            emit_cell(pp[r * Wm + b]);
                            emit_cell(cl[r * Wm + b]);
                        }
                    }
                }
            }
        };

        const int numMuls = (int)muls.size();
        const int numSuper = numSimp + numMuls;
        auto super_of_node = [&](int u) -> int {
            if (u < baseNode) return -1;
            int idx = cell_owner[u - baseNode];
            int mid = node_mul_id[idx];
            return (mid >= 0) ? (numSimp + mid) : idx;
        };
        auto sup_depth = [&](int sup) -> int {
            if (sup < numSimp) return asap[baseNode + sup];
            const MulMacro& mm = muls[sup - numSimp];
            return asap[baseNode + mul_arena[mm.cell_off + (mm.W - 1) * mm.W + (mm.W - 1)]];
        };
        auto sup_child_prio = [&](int sup) -> int {
            if (sup < numSimp) return (loc_weight[baseNode + sup] << 16) + (asap[baseNode + sup] & 0xFFFF);
            const MulMacro& mm = muls[sup - numSimp];
            int last_c = mul_arena[mm.cell_off + (mm.W - 1) * mm.W + (mm.W - 1)];
            return ((loc_weight[baseNode + last_c] + mm.W * 2) << 16) + (asap[baseNode + last_c] & 0xFFFF);
        };

        // Compute root supers (outdeg == 0 among supers) in 1 lightweight O(numSimp) scan (ZERO adjacency arrays!)
        std::vector<uint8_t>& has_sup_consumer = ws.has_sup_consumer; has_sup_consumer.assign(numSuper, 0);
        for (int i = 0; i < numSimp; i++) {
            if (!live[i] || cell_owner[i] != i || node_mul_id[i] != -1) continue;
            const SimpNode& nd = simp_nodes[i];
            int s0 = super_of_node(nd.a); if (s0 >= 0 && s0 != i) has_sup_consumer[s0] = 1;
            int s1 = super_of_node(nd.b); if (s1 >= 0 && s1 != i) has_sup_consumer[s1] = 1;
            if (nd.op >= OP_MUX0 && nd.op <= OP_FA) {
                int s2 = super_of_node(nd.c); if (s2 >= 0 && s2 != i) has_sup_consumer[s2] = 1;
            }
        }
        for (int mid = 0; mid < numMuls; mid++) {
            int sup = numSimp + mid;
            for (int b = 0; b < muls[mid].W; b++) {
                int sa = super_of_node(muls[mid].A[b]); if (sa >= 0 && sa != sup) has_sup_consumer[sa] = 1;
                int sb = super_of_node(muls[mid].B[b]); if (sb >= 0 && sb != sup) has_sup_consumer[sb] = 1;
            }
        }

        std::vector<int> roots;
        roots.reserve(F + O + 64);
        for (int i = 0; i < numSimp; i++) {
            if (live[i] && cell_owner[i] == i && node_mul_id[i] == -1 && !has_sup_consumer[i]) roots.push_back(i);
        }
        for (int mid = 0; mid < numMuls; mid++) {
            if (!has_sup_consumer[numSimp + mid]) roots.push_back(numSimp + mid);
        }
        if (rf.active) {
            std::vector<uint8_t> is_rf_ctrl_root(numSimp, 0);
            for (int x : rf_extra_sink_sigs) {
                int id = sig_lit[x] >> 1;
                if (id >= baseNode) is_rf_ctrl_root[cell_owner[id - baseNode]] = 1;
            }
            std::sort(roots.begin(), roots.end(), [&](int x, int y) {
                uint8_t rx = (x < numSimp) ? is_rf_ctrl_root[x] : 0;
                uint8_t ry = (y < numSimp) ? is_rf_ctrl_root[y] : 0;
                if (rx != ry) return rx > ry; // Stage-1 write-port control/data cones first!
                return sup_depth(x) < sup_depth(y);
            });
        } else {
            std::sort(roots.begin(), roots.end(), [&](int x, int y) { return sup_depth(x) < sup_depth(y); });
        }

        std::vector<uint8_t>& color = ws.color; color.assign(numSuper, 0);
        bool cycle_found = false;
        std::vector<int>& stk = ws.stk; stk.clear(); stk.reserve(numSimp + 64);
        int child_buf[64];

        auto run_3color_dfs = [&](int start_sup) {
            if (color[start_sup] == 2 || cycle_found) return;
            stk.push_back(start_sup << 1);
            while (!stk.empty()) {
                int top = stk.back(), u = top >> 1;
                if ((top & 1) == 0) {
                    if (color[u] == 2) { stk.pop_back(); continue; }
                    if (color[u] == 1) { cycle_found = true; stk.clear(); return; }
                    color[u] = 1;
                    stk.back() = (u << 1) | 1;
                    if (u >= numSimp) {
                        const MulMacro& mm = muls[u - numSimp];
                        int nc = 0;
                        for (int b = 0; b < mm.W; b++) {
                            int sa = super_of_node(mm.A[b]);
                            if (sa >= 0 && sa != u) {
                                if (color[sa] == 1) { cycle_found = true; stk.clear(); return; }
                                if (color[sa] == 0) child_buf[nc++] = sa;
                            }
                            int sb = super_of_node(mm.B[b]);
                            if (sb >= 0 && sb != u) {
                                if (color[sb] == 1) { cycle_found = true; stk.clear(); return; }
                                if (color[sb] == 0) child_buf[nc++] = sb;
                            }
                        }
                        std::sort(child_buf, child_buf + nc);
                        nc = (int)(std::unique(child_buf, child_buf + nc) - child_buf);
                        std::sort(child_buf, child_buf + nc, [&](int x, int y) { return sup_child_prio(x) > sup_child_prio(y); });
                        for (int j = 0; j < nc; j++) stk.push_back(child_buf[j] << 1);
                    } else {
                        const SimpNode& nd = simp_nodes[u];
                        if (nd.op == OP_FA) {
                            int ca = super_of_node(nd.a); if (ca == u) ca = -1;
                            int cb = super_of_node(nd.b); if (cb == u) cb = -1;
                            int cc = super_of_node(nd.c); if (cc == u) cc = -1;
                            if ((ca >= 0 && color[ca] == 1) || (cb >= 0 && color[cb] == 1) || (cc >= 0 && color[cc] == 1)) {
                                cycle_found = true; stk.clear(); return;
                            }
                            if (ca >= 0 && cb >= 0 && sup_child_prio(ca) > sup_child_prio(cb)) std::swap(ca, cb);
                            if (ca >= 0 && color[ca] == 0) stk.push_back(ca << 1);
                            if (cb >= 0 && color[cb] == 0) stk.push_back(cb << 1);
                            if (cc >= 0 && color[cc] == 0) stk.push_back(cc << 1);
                        } else {
                            int ch[3], nc = 0;
                            int c0 = super_of_node(nd.a);
                            if (c0 >= 0 && c0 != u) {
                                if (color[c0] == 1) { cycle_found = true; stk.clear(); return; }
                                if (color[c0] == 0) ch[nc++] = c0;
                            }
                            int c1 = super_of_node(nd.b);
                            if (c1 >= 0 && c1 != u && c1 != c0) {
                                if (color[c1] == 1) { cycle_found = true; stk.clear(); return; }
                                if (color[c1] == 0) ch[nc++] = c1;
                            }
                            if (nd.op >= OP_MUX0 && nd.op <= OP_MUX1) {
                                int c2 = super_of_node(nd.c);
                                if (c2 >= 0 && c2 != u && c2 != c0 && c2 != c1) {
                                    if (color[c2] == 1) { cycle_found = true; stk.clear(); return; }
                                    if (color[c2] == 0) ch[nc++] = c2;
                                }
                            }
                            if (nc == 2 && sup_child_prio(ch[0]) > sup_child_prio(ch[1])) std::swap(ch[0], ch[1]);
                            else if (nc == 3) {
                                if (sup_child_prio(ch[0]) > sup_child_prio(ch[1])) std::swap(ch[0], ch[1]);
                                if (sup_child_prio(ch[1]) > sup_child_prio(ch[2])) std::swap(ch[1], ch[2]);
                                if (sup_child_prio(ch[0]) > sup_child_prio(ch[1])) std::swap(ch[0], ch[1]);
                            }
                            for (int j = 0; j < nc; j++) stk.push_back(ch[j] << 1);
                        }
                    }
                } else {
                    color[u] = 2;
                    if (u >= numSimp) emit_mul_systolic(u - numSimp);
                    else emit_cell(u);
                    stk.pop_back();
                }
            }
        };

        for (int r : roots) run_3color_dfs(r);
        for (int i = 0; i < numSimp && !cycle_found; i++) {
            if (live[i] && cell_owner[i] == i && node_mul_id[i] == -1 && color[i] == 0) run_3color_dfs(i);
        }
        for (int mid = 0; mid < numMuls && !cycle_found; mid++) {
            if (color[numSimp + mid] == 0) run_3color_dfs(numSimp + mid);
        }

        if (cycle_found) {
            auto mk_ord = [](uint8_t op, int u, int v) -> SimpNode {
                if (u > v) std::swap(u, v);
                return {op, u, v, 0};
            };
            for (int idx = 0; idx < numSimp; idx++) {
                int eid = fa_ext_id[idx];
                if (eid < 0) continue;
                const FaExtras& fe = fa_ext[eid];
                if (simp_nodes[idx].op == OP_FA) {
                    int a = simp_nodes[idx].a, b = simp_nodes[idx].b, cin = simp_nodes[idx].c;
                    int t_node = baseNode + fe.raw_t;
                    simp_nodes[fe.raw_ab] = mk_ord(OP_AND, a, b);
                    simp_nodes[fe.raw_t]  = mk_ord(OP_XOR, a, b);
                    simp_nodes[fe.raw_tc] = mk_ord(OP_AND, t_node, cin);
                    simp_nodes[idx]       = mk_ord(OP_XOR, t_node, cin);
                    simp_nodes[fe.cout_idx] = mk_ord(OP_OR, baseNode + fe.raw_ab, baseNode + fe.raw_tc);
                    live[fe.raw_ab] = live[fe.raw_t] = live[fe.raw_tc] = live[idx] = live[fe.cout_idx] = 1;
                } else if (simp_nodes[idx].op == OP_HA) {
                    int a = simp_nodes[idx].a, b = simp_nodes[idx].b;
                    simp_nodes[idx]         = mk_ord(OP_XOR, a, b);
                    simp_nodes[fe.cout_idx] = mk_ord(OP_AND, a, b);
                    live[idx] = live[fe.cout_idx] = 1;
                }
            }
            sched_old_idx.clear();
            for (int i = 0; i < numSimp; i++) {
                if (live[i]) sched_old_idx.push_back(i);
            }
        }
    }

    // 6. Fused First-Touch FF Cache-Line Permutation + Gate Remap + Single-Pass Exact Next-Use!
    const int S = (int)sched_old_idx.size();
    std::vector<int>& node_remap = asap;
    for (int u = 0; u < baseNode; u++) node_remap[u] = u;
    const bool permute_ffs = (!rf.active && F > 1 && S > 0);
    int next_ff_id = 0;
    uint8_t* ff_seen_ptr = nullptr;
    if (permute_ffs) {
        ws.vis.assign(F, 0);
        ff_seen_ptr = ws.vis.data();
    }
    #pragma omp parallel for schedule(static) if(S >= 16384)
    for (int p = 0; p < S; p++) node_remap[baseNode + sched_old_idx[p]] = baseNode + p;

    constexpr int INF_USE = 1000000000;
    const int totalNodes = baseNode + S;
    std::vector<SchedNode>& sched = ws.sched;
    sched.resize(S);

    if (!permute_ffs && S >= 16384) {
        const int* nr_ro = node_remap.data();
        const int* soi_ro = sched_old_idx.data();
        const SimpNode* sn_ro = simp_nodes.data();
        SchedNode* sc_out = sched.data();
        #pragma omp parallel for schedule(static)
        for (int p = 0; p < S; p++) {
            const SimpNode& src = sn_ro[soi_ro[p]];
            SchedNode nd{};
            nd.op = src.op;
            nd.a = nr_ro[src.a];
            if (!is_partner_op(src.op)) {
                nd.b = nr_ro[src.b];
                if (src.op >= OP_MUX0 && src.op <= OP_FA) nd.c = nr_ro[src.c];
            }
            sc_out[p] = nd;
        }
    } else {
        auto remap_op = [&](int u) -> int {
            if (permute_ffs) {
                int f = u - (1 + I);
                if ((unsigned)f < (unsigned)F && !ff_seen_ptr[f]) {
                    ff_seen_ptr[f] = 1;
                    node_remap[u] = 1 + I + (next_ff_id++);
                }
            }
            return node_remap[u];
        };

        for (int p = 0; p < S; p++) {
            if (p + 24 < S) __builtin_prefetch(&simp_nodes[sched_old_idx[p + 24]], 0, 0);
            const SimpNode& src = simp_nodes[sched_old_idx[p]];
            SchedNode nd{};
            nd.op = src.op;
            if (is_partner_op(src.op)) {
                nd.a = node_remap[src.a];
            } else {
                nd.a = remap_op(src.a);
                nd.b = remap_op(src.b);
                if (src.op >= OP_MUX0 && src.op <= OP_FA) {
                    nd.c = remap_op(src.c);
                }
            }
            sched[p] = nd;
        }
    }
    if (permute_ffs) {
        for (int f = 0; f < F; f++) {
            if (!ff_seen_ptr[f]) node_remap[1 + I + f] = 1 + I + (next_ff_id++);
        }
    }

    // Single backward sweep attaches BOTH exact next-use AND last_use_global simultaneously!
    std::vector<int>& last_use_global = ws.last_use_global;
    last_use_global.assign(totalNodes, -1);
    {
        std::vector<int>& next_ref = ws.next_ref; next_ref.assign(totalNodes, INF_USE);
        int* nr = next_ref.data();
        int* lu = last_use_global.data();
        for (int p = S - 1; p >= 0; p--) {
            SchedNode& nd = sched[p];
            nd.nu_out = nr[baseNode + p];
            if (is_partner_op(nd.op)) continue;
            int a = nd.a, b = nd.b;
            int nra = nr[a]; nd.nu_a = nra; if (nra == INF_USE) lu[a] = p;
            int nrb = nr[b]; nd.nu_b = nrb; if (nrb == INF_USE) lu[b] = p;
            if (nd.op >= OP_MUX0 && nd.op <= OP_FA) {
                int cc = nd.c;
                int nrc = nr[cc]; nd.nu_c = nrc; if (nrc == INF_USE) lu[cc] = p;
                nr[cc] = p;
            }
            nr[a] = p;
            nr[b] = p;
        }
    }

    // Attach Sinks (with direct in-place FF write optimization!)
    const int ff_slot_base = PI_SLOT_BASE + I;
    const int out_base = PI_SLOT_BASE + I + F + numRfPseudoInputs;
    const int rf_sink_base = out_base + O;
    const int staged_ff_base = rf_sink_base + (int)rf_extra_sink_sigs.size();

    if (rf.active) {
        int P = rf.P, K = rf.K, W = rf.W;
        rf.we_slots.resize(P);
        rf.waddr_slots.assign(P, std::vector<int>(K));
        rf.wdata_slot_base.resize(P);
        for (int p = 0; p < P; p++) rf.we_slots[p] = rf_sink_base + p;
        for (int p = 0; p < P; p++) for (int b = 0; b < K; b++) rf.waddr_slots[p][b] = rf_sink_base + P + p * K + b;
        for (int p = 0; p < P; p++) rf.wdata_slot_base[p] = rf_sink_base + P + P * K + p * W;
    }

    std::vector<int>& sink_head = ws.sink_head; sink_head.assign(S, -1);
    struct SinkEntry { int target_slot; uint8_t inv; int next; };
    std::vector<SinkEntry> gate_sinks;
    gate_sinks.reserve((size_t)(F - ff_start_idx) + O + rf_extra_sink_sigs.size());
    std::vector<std::pair<int, int>> direct_copies;
    std::vector<int> staged_ff_dst;
    staged_ff_dst.reserve(F);
    int num_staged_ffs = 0;

    std::vector<uint8_t> ff_read_by_direct(F, 0); // indexed by remapped ff index (ff_node - (1 + I))!
    for (int f = ff_start_idx; f < F; f++) {
        int u = node_remap[sig_lit[c.d[f]] >> 1];
        if (u >= 1 + I && u < 1 + I + F) ff_read_by_direct[u - (1 + I)] = 1;
    }
    for (int j = 0; j < O; j++) {
        int u = node_remap[sig_lit[c.out[j]] >> 1];
        if (u >= 1 + I && u < 1 + I + F) ff_read_by_direct[u - (1 + I)] = 1;
    }
    for (int x : rf_extra_sink_sigs) {
        int u = node_remap[sig_lit[x] >> 1];
        if (u >= 1 + I && u < 1 + I + F) ff_read_by_direct[u - (1 + I)] = 1;
    }

    for (int f = ff_start_idx; f < F; f++) {
        int lit = sig_lit[c.d[f]];
        int u = node_remap[lit >> 1];
        uint8_t inv = (uint8_t)(lit & 1);
        int ff_node = node_remap[1 + I + f];
        int rem_f = ff_node - (1 + I);
        int ff_dst = ff_slot_base + rem_f;
        if (u >= baseNode) {
            int p = u - baseNode;
            if (!ff_read_by_direct[rem_f] && p >= last_use_global[ff_node]) {
                gate_sinks.push_back({ff_dst, inv, sink_head[p]});
                sink_head[p] = (int)gate_sinks.size() - 1;
            } else {
                int stg = staged_ff_base + num_staged_ffs++;
                gate_sinks.push_back({stg, inv, sink_head[p]});
                sink_head[p] = (int)gate_sinks.size() - 1;
                staged_ff_dst.push_back(ff_dst);
            }
        } else {
            if (u == ff_node && inv == 0) continue;
            if (!ff_read_by_direct[rem_f] && last_use_global[ff_node] == -1) {
                direct_copies.push_back({ff_dst, (u << 1) | inv});
            } else {
                int stg = staged_ff_base + num_staged_ffs++;
                direct_copies.push_back({stg, (u << 1) | inv});
                staged_ff_dst.push_back(ff_dst);
            }
        }
    }
    for (int j = 0; j < O; j++) {
        int lit = sig_lit[c.out[j]];
        int u = node_remap[lit >> 1];
        uint8_t inv = (uint8_t)(lit & 1);
        if (u >= baseNode) {
            int p = u - baseNode;
            gate_sinks.push_back({out_base + j, inv, sink_head[p]});
            sink_head[p] = (int)gate_sinks.size() - 1;
        } else {
            direct_copies.push_back({out_base + j, (u << 1) | inv});
        }
    }
    for (size_t i = 0; i < rf_extra_sink_sigs.size(); i++) {
        int lit = sig_lit[rf_extra_sink_sigs[i]];
        int u = node_remap[lit >> 1];
        uint8_t inv = (uint8_t)(lit & 1);
        int dst_sl = rf_sink_base + (int)i;
        if (u >= baseNode) {
            int p = u - baseNode;
            gate_sinks.push_back({dst_sl, inv, sink_head[p]});
            sink_head[p] = (int)gate_sinks.size() - 1;
        } else {
            direct_copies.push_back({dst_sl, (u << 1) | inv});
        }
    }

    const int cross_spill_base = staged_ff_base + num_staged_ffs;

    constexpr int TARGET_CHUNK = 32768;
    std::vector<int> chunk_bounds;
    if (S > 0) {
        chunk_bounds.push_back(0);
        int pos = TARGET_CHUNK;
        while (pos < S) {
            while (pos < S && is_partner_op(sched[pos].op)) pos++;
            if (pos < S) chunk_bounds.push_back(pos);
            pos += TARGET_CHUNK;
        }
        chunk_bounds.push_back(S);
    }
    const int numChunks = (S > 0) ? ((int)chunk_bounds.size() - 1) : 0;

    std::vector<int>& cross_slot = ws.cross_slot; cross_slot.assign(S, -1);
    int num_cross_spills = 0;
    if (numChunks > 1) {
        std::vector<int>& exp_head = ws.exp_head; exp_head.assign(S, -1); std::vector<int>& exp_next = ws.exp_next; exp_next.clear(); std::vector<int>& exp_slot = ws.exp_slot; exp_slot.clear();
        exp_next.reserve(S / 4);
        exp_slot.reserve(S / 4);
        // 2-level bitset lowest-slot-first allocator (640 * 64 = 40,960 slots) -> packs adjacent allocations into the same 64B cache lines!
        constexpr int CROSS_WORDS = 640;
        uint64_t c_free[CROSS_WORDS];
        uint64_t c_lvl1[10];
        std::fill(c_free, c_free + CROSS_WORDS, ~0ULL);
        std::fill(c_lvl1, c_lvl1 + 10, ~0ULL);
        std::vector<int> extra_cross;
        int extra_bump = CROSS_WORDS * 64;

        for (int c_idx = 0; c_idx < numChunks; c_idx++) {
            int Lc = chunk_bounds[c_idx], Rc = chunk_bounds[c_idx + 1];
            for (int p = Lc; p < Rc; p++) {
                if (p > 0) {
                    for (int e = exp_head[p - 1]; e != -1; e = exp_next[e]) {
                        int idx_c = exp_slot[e] - cross_spill_base;
                        if (idx_c < CROSS_WORDS * 64) {
                            int w = idx_c >> 6;
                            c_free[w] |= (1ULL << (idx_c & 63));
                            c_lvl1[w >> 6] |= (1ULL << (w & 63));
                        } else {
                            extra_cross.push_back(exp_slot[e]);
                        }
                    }
                }
                int u = baseNode + p;
                int lu = last_use_global[u];
                if (lu >= Rc) {
                    int sl = -1;
                    for (int g1 = 0; g1 < 10; g1++) {
                        if (c_lvl1[g1] != 0ULL) {
                            int w = (g1 << 6) + __builtin_ctzll(c_lvl1[g1]);
                            int bit = __builtin_ctzll(c_free[w]);
                            c_free[w] &= c_free[w] - 1ULL;
                            if (c_free[w] == 0ULL) c_lvl1[g1] &= ~(1ULL << (w & 63));
                            int idx_c = (w << 6) + bit;
                            if (idx_c + 1 > num_cross_spills) num_cross_spills = idx_c + 1;
                            sl = cross_spill_base + idx_c;
                            break;
                        }
                    }
                    if (sl == -1) {
                        if (!extra_cross.empty()) { sl = extra_cross.back(); extra_cross.pop_back(); }
                        else {
                            int idx_c = extra_bump++;
                            if (idx_c + 1 > num_cross_spills) num_cross_spills = idx_c + 1;
                            sl = cross_spill_base + idx_c;
                        }
                    }
                    cross_slot[p] = sl;
                    int idx = (int)exp_slot.size();
                    exp_slot.push_back(sl);
                    exp_next.push_back(exp_head[lu]);
                    exp_head[lu] = idx;
                }
            }
        }
    }
    const int warm_spill_base = cross_spill_base + num_cross_spills;

    // 7. Ultra-Fast Register-State-Only Parallel 16-Thread JIT Compilation (~3.5 ms total!)
    // Uses AVX2 15-register SIMD CAM lookup (`reg_node[0..15]`) + precomputed `SchedNode.nu_*` -> ZERO hash tables, ZERO binary searches!
    std::vector<JitEmitter>& chunk_jits = ws.chunk_jits;
    if ((int)chunk_jits.size() < numChunks) chunk_jits.resize(numChunks);
    if ((int)ws.jit_loc_in_mem.size() < numChunks) ws.jit_loc_in_mem.resize(numChunks);
    if ((int)ws.jit_loc_slot.size() < numChunks) ws.jit_loc_slot.resize(numChunks);
    std::vector<int> chunk_warm_spills(numChunks, 0);

    #pragma omp parallel for schedule(dynamic, 1) if(numChunks > 1)
    for (int c_idx = 0; c_idx < numChunks; c_idx++) {
        const int Lc = chunk_bounds[c_idx];
        const int Rc = chunk_bounds[c_idx + 1];
        const int lenC = Rc - Lc;
        constexpr int NUM_REGS = 15;
        constexpr int SCRATCH_REG = 15;

        std::vector<uint8_t>& loc_in_mem = ws.jit_loc_in_mem[c_idx];
        if ((int)loc_in_mem.size() < lenC) loc_in_mem.resize(lenC);
        std::memset(loc_in_mem.data(), 0, (size_t)lenC);
        std::vector<int>& loc_slot = ws.jit_loc_slot[c_idx];
        if ((int)loc_slot.size() < lenC) loc_slot.resize(lenC);

        alignas(32) int reg_node[16];
        int reg_nu[16];
        std::fill(reg_node, reg_node + 16, -1);
        std::fill(reg_nu, reg_nu + 16, INF_USE);

        // 2-cycle AVX2 SIMD lookup in 15-entry register file!
        auto find_reg = [&](int u) -> int {
            __m256i vu = _mm256_set1_epi32(u);
            __m256i c0 = _mm256_cmpeq_epi32(_mm256_load_si256((const __m256i*)(reg_node + 0)), vu);
            __m256i c1 = _mm256_cmpeq_epi32(_mm256_load_si256((const __m256i*)(reg_node + 8)), vu);
            int m = (_mm256_movemask_ps(_mm256_castsi256_ps(c0)) |
                    (_mm256_movemask_ps(_mm256_castsi256_ps(c1)) << 8)) & 0x7FFF;
            return m ? __builtin_ctz(m) : -1;
        };

        auto is_in_mem = [&](int u) -> bool {
            if (u < baseNode + Lc) return true;
            return loc_in_mem[u - (baseNode + Lc)] != 0;
        };
        auto get_mem_slot = [&](int u) -> int {
            if (u < baseNode + Lc) {
                if (u == 0) return 0;
                if (u < baseNode) return (PI_SLOT_BASE - 1) + u;
                return cross_slot[u - baseNode];
            }
            return loc_slot[u - (baseNode + Lc)];
        };
        auto map_chunk_nu = [&](int u, int raw_nu) -> int {
            if (raw_nu < Rc) return raw_nu;
            if (u >= baseNode + Lc && cross_slot[u - baseNode] != -1) return Rc;
            return INF_USE;
        };

        uint64_t disp8_2b_free = (1ULL << HOT_DISP8_2B) - 1ULL;
        uint64_t disp8_3b_free = (1ULL << HOT_DISP8_3B) - 1ULL;
        uint64_t warm_free_mask[64];
        std::fill(warm_free_mask, warm_free_mask + 64, ~0ULL);
        uint64_t warm_grp_nonfull = ~0ULL; // 1 bit per 64-slot word -> O(1) lowest-free-slot lookup across 4096 slots!
        std::vector<int> warm_extra;
        int warm_bump = 4096;
        int max_warm_used = 0;

        auto alloc_local_spill = [&](int dist) -> int {
            if (dist <= 256) {
                if (disp8_2b_free != 0) {
                    int bit = __builtin_ctzll(disp8_2b_free);
                    disp8_2b_free &= disp8_2b_free - 1ULL;
                    return 2 + bit;
                }
                if (disp8_3b_free != 0) {
                    int bit = __builtin_ctzll(disp8_3b_free);
                    disp8_3b_free &= disp8_3b_free - 1ULL;
                    return 56 + bit;
                }
            } else if (dist <= 1024) {
                if (__builtin_popcountll(disp8_2b_free) > 20) {
                    int bit = __builtin_ctzll(disp8_2b_free);
                    disp8_2b_free &= disp8_2b_free - 1ULL;
                    return 2 + bit;
                }
                if (disp8_3b_free != 0) {
                    int bit = __builtin_ctzll(disp8_3b_free);
                    disp8_3b_free &= disp8_3b_free - 1ULL;
                    return 56 + bit;
                }
            } else if (dist <= 6144) {
                if (__builtin_popcountll(disp8_3b_free) > 16) {
                    int bit = __builtin_ctzll(disp8_3b_free);
                    disp8_3b_free &= disp8_3b_free - 1ULL;
                    return 56 + bit;
                }
                if (__builtin_popcountll(disp8_2b_free) > 28) {
                    int bit = __builtin_ctzll(disp8_2b_free);
                    disp8_2b_free &= disp8_2b_free - 1ULL;
                    return 2 + bit;
                }
            }
            if (warm_grp_nonfull != 0ULL) {
                int g = __builtin_ctzll(warm_grp_nonfull);
                int bit = __builtin_ctzll(warm_free_mask[g]);
                warm_free_mask[g] &= warm_free_mask[g] - 1ULL;
                if (warm_free_mask[g] == 0ULL) warm_grp_nonfull &= ~(1ULL << g);
                int idx = (g << 6) + bit;
                if (idx + 1 > max_warm_used) max_warm_used = idx + 1;
                return warm_spill_base + idx;
            }
            if (!warm_extra.empty()) {
                int sl = warm_extra.back();
                warm_extra.pop_back();
                return sl;
            }
            int idx = warm_bump++;
            if (idx + 1 > max_warm_used) max_warm_used = idx + 1;
            return warm_spill_base + idx;
        };

        auto free_local_spill = [&](int sl) {
            if (sl >= 2 && sl < 56) disp8_2b_free |= (1ULL << (sl - 2));
            else if (sl >= 56 && sl < 112) disp8_3b_free |= (1ULL << (sl - 56));
            else if (sl >= warm_spill_base && sl < warm_spill_base + 4096) {
                int idx = sl - warm_spill_base;
                int g = idx >> 6;
                warm_free_mask[g] |= (1ULL << (idx & 63));
                warm_grp_nonfull |= (1ULL << g);
            } else if (sl >= warm_spill_base + 4096) warm_extra.push_back(sl);
        };

        JitEmitter& jit = chunk_jits[c_idx];
        jit.reset_and_reserve((size_t)lenC * 16 + 2048);
        jit.ensure_space(512);
        jit.emit_prologue();

        auto spill_node_from_reg = [&](int r, int cp) {
            int w = reg_node[r];
            if (!is_in_mem(w)) {
                int li = w - (baseNode + Lc);
                int sl = (cross_slot[w - baseNode] != -1) ? cross_slot[w - baseNode]
                                                          : alloc_local_spill(reg_nu[r] - cp);
                jit.vmov_store(sl, r);
                loc_slot[li] = sl;
                loc_in_mem[li] = 1;
            }
            reg_node[r] = -1;
            reg_nu[r] = INF_USE;
        };

        const int bh_free  = (is_deep_ribbon || rf.active) ? 96 : 24;
        const int bh_clean = (is_deep_ribbon || rf.active) ? 64 : 24;
        auto bypass_horizon = [&](uint32_t pinned_mask, int cp) -> int {
            int max_nu = -1, best_r = -1;
            #pragma GCC unroll 15
            for (int r = 0; r < NUM_REGS; r++) {
                if ((pinned_mask >> r) & 1) continue;
                if (reg_node[r] == -1 || reg_nu[r] == INF_USE) return cp + bh_free;
                if (reg_nu[r] > max_nu) { max_nu = reg_nu[r]; best_r = r; }
            }
            if (best_r != -1 && is_in_mem(reg_node[best_r])) return std::min(max_nu, cp + bh_clean);
            return std::min(max_nu, cp + 20);
        };

        auto pick_reg = [&](uint32_t pinned_mask, int cp) -> int {
            #pragma GCC unroll 15
            for (int r = 0; r < NUM_REGS; r++) {
                if ((pinned_mask >> r) & 1) continue;
                if (reg_node[r] == -1 || reg_nu[r] == INF_USE) {
                    reg_node[r] = -1;
                    reg_nu[r] = INF_USE;
                    return r;
                }
            }
            int best_r = -1, best_score = -1;
            #pragma GCC unroll 15
            for (int r = 0; r < NUM_REGS; r++) {
                if ((pinned_mask >> r) & 1) continue;
                // Only give a gentle +8 clean-eviction bonus when far away (reg_nu > cp + 48) so near-term values are never prematurely evicted!
                int score = reg_nu[r] + ((reg_nu[r] > cp + 48 && is_in_mem(reg_node[r])) ? 8 : 0);
                if (score > best_score) {
                    best_score = score;
                    best_r = r;
                }
            }
            spill_node_from_reg(best_r, cp);
            return best_r;
        };

        auto ensure_in_reg = [&](int u, int nu_after_p, uint32_t& pinned_mask, int cp) -> int {
            int r = find_reg(u);
            int cnu = map_chunk_nu(u, nu_after_p);
            if (r != -1) {
                reg_nu[r] = cnu;
                pinned_mask |= (1u << r);
                return r;
            }
            r = pick_reg(pinned_mask, cp);
            jit.vmov_load(r, get_mem_slot(u));
            reg_node[r] = u;
            reg_nu[r] = cnu;
            pinned_mask |= (1u << r);
            return r;
        };

        auto emit_sinks_for_gate = [&](int gate_p, int reg_r) {
            if (sink_head[gate_p] == -1) return;
            bool has_inv = false;
            for (int e = sink_head[gate_p]; e != -1; e = gate_sinks[e].next) {
                jit.ensure_space(16);
                if (!gate_sinks[e].inv) jit.vmov_store(gate_sinks[e].target_slot, reg_r);
                else has_inv = true;
            }
            if (has_inv) {
                jit.vpxor_rm(SCRATCH_REG, reg_r, 1);
                for (int e = sink_head[gate_p]; e != -1; e = gate_sinks[e].next) {
                jit.ensure_space(16);
                    if (gate_sinks[e].inv) jit.vmov_store(gate_sinks[e].target_slot, SCRATCH_REG);
                }
            }
        };

        auto cleanup_input = [&](int inp, int raw_nu) {
            int cnu = map_chunk_nu(inp, raw_nu);
            if (cnu == INF_USE) {
                int r = find_reg(inp);
                if (r != -1) { reg_node[r] = -1; reg_nu[r] = INF_USE; }
                if (inp >= baseNode + Lc && cross_slot[inp - baseNode] == -1) {
                    int li = inp - (baseNode + Lc);
                    if (loc_in_mem[li]) {
                        free_local_spill(loc_slot[li]);
                        loc_in_mem[li] = 0;
                    }
                }
            }
        };

        for (int p = Lc; p < Rc; p++) {
            jit.ensure_space(128);
            const SchedNode& nd = sched[p];
            const int u_out = baseNode + p;
            uint32_t pinned = 0;

            if (nd.op == OP_FA) {
                int p_end = p + 1;
                int p_t = -1, p_ab = -1, p_tc = -1;
                while (p_end + 1 < Rc && sched[p_end + 1].op >= OP_FA_T) {
                    p_end++;
                    if (sched[p_end].op == OP_FA_T)  p_t = p_end;
                    if (sched[p_end].op == OP_FA_AB) p_ab = p_end;
                    if (sched[p_end].op == OP_FA_TC) p_tc = p_end;
                }
                auto bind_out = [&](int reg_r, int pos_k) {
                    int u_k = baseNode + pos_k;
                    int cnu = map_chunk_nu(u_k, sched[pos_k].nu_out);
                    reg_node[reg_r] = u_k;
                    reg_nu[reg_r] = cnu;
                };

                if (p_t == -1 && p_ab == -1 && p_tc == -1) {
                    // Untapped FA(a, b, c) is 100% symmetric in (a, b, c)!
                    // Sort any operand missing from registers (with largest next-use) into slot `fc` so it can fuse directly into `vpxor_rm`!
                    int fa = nd.a, fb = nd.b, fc = nd.c;
                    int nua = nd.nu_a, nub = nd.nu_b, nuc = nd.nu_c;
                    auto miss_score = [&](int u, int raw_nu) -> int {
                        if (find_reg(u) != -1 || !is_in_mem(u)) return -1;
                        return map_chunk_nu(u, raw_nu);
                    };
                    int sa = miss_score(fa, nua), sb = miss_score(fb, nub), sc = miss_score(fc, nuc);
                    if (sa > sb && sa > sc) { std::swap(fa, fc); std::swap(nua, nuc); std::swap(sa, sc); }
                    else if (sb > sc)       { std::swap(fb, fc); std::swap(nub, nuc); std::swap(sb, sc); }

                    int ra = ensure_in_reg(fa, nua, pinned, p);
                    int rb = ensure_in_reg(fb, nub, pinned, p);
                    int rc0 = find_reg(fc);
                    int cnuc = map_chunk_nu(fc, nuc);
                    bool c_byp = (rc0 == -1 && is_in_mem(fc) && cnuc >= bypass_horizon(pinned, p));
                    if (c_byp) {
                        jit.vpxor_rr(SCRATCH_REG, ra, rb);
                        int dst_c = pick_reg(0, p);
                        jit.vpand_rr(dst_c, ra, rb);
                        int dst_s = pick_reg(1u << dst_c, p);
                        jit.vpxor_rm(dst_s, SCRATCH_REG, get_mem_slot(fc));
                        jit.vpandn_rr(SCRATCH_REG, dst_s, SCRATCH_REG);
                        jit.vpor_rr(dst_c, dst_c, SCRATCH_REG);

                        bind_out(dst_s, p);
                        bind_out(dst_c, p + 1);
                        cleanup_input(fa, nua);
                        cleanup_input(fb, nub);
                        cleanup_input(fc, nuc);
                        emit_sinks_for_gate(p, dst_s);
                        emit_sinks_for_gate(p + 1, dst_c);
                        if (reg_nu[dst_s] == INF_USE) reg_node[dst_s] = -1;
                        if (reg_nu[dst_c] == INF_USE) reg_node[dst_c] = -1;
                    } else {
                        int rc = ensure_in_reg(fc, nuc, pinned, p);
                        jit.vpxor_rr(SCRATCH_REG, ra, rb);
                        int dst_c = pick_reg(1u << rc, p);
                        jit.vpand_rr(dst_c, ra, rb);
                        int dst_s = pick_reg(1u << dst_c, p);
                        jit.vpxor_rr(dst_s, SCRATCH_REG, rc);
                        jit.vpandn_rr(SCRATCH_REG, dst_s, SCRATCH_REG);
                        jit.vpor_rr(dst_c, dst_c, SCRATCH_REG);

                        bind_out(dst_s, p);
                        bind_out(dst_c, p + 1);
                        cleanup_input(fa, nua);
                        cleanup_input(fb, nub);
                        cleanup_input(fc, nuc);
                        emit_sinks_for_gate(p, dst_s);
                        emit_sinks_for_gate(p + 1, dst_c);
                        if (reg_nu[dst_s] == INF_USE) reg_node[dst_s] = -1;
                        if (reg_nu[dst_c] == INF_USE) reg_node[dst_c] = -1;
                    }
                } else {
                    int ra = ensure_in_reg(nd.a, nd.nu_a, pinned, p);
                    int rb = ensure_in_reg(nd.b, nd.nu_b, pinned, p);
                    int rc = ensure_in_reg(nd.c, nd.nu_c, pinned, p);
                    uint32_t keep = (1u << ra) | (1u << rb) | (1u << rc);
                    int rt = (p_t != -1) ? pick_reg(keep, p) : SCRATCH_REG;
                    if (p_t != -1) keep |= (1u << rt);
                    jit.vpxor_rr(rt, ra, rb);

                    int rab = pick_reg(keep, p);
                    keep |= (1u << rab);
                    jit.vpand_rr(rab, ra, rb);

                    keep &= ~((1u << ra) | (1u << rb));
                    if (p_t != -1) keep |= (1u << rt);
                    keep |= (1u << rab);
                    const bool use_andn_tc = (p_t == -1 && p_tc == -1);
                    if (!use_andn_tc) keep |= (1u << rc);

                    int dst_s = pick_reg(keep, p);
                    keep |= (1u << dst_s);
                    jit.vpxor_rr(dst_s, rt, rc);

                    int rtc = (p_tc != -1) ? pick_reg(keep, p) : ((p_t != -1) ? SCRATCH_REG : rt);
                    if (p_tc != -1) keep |= (1u << rtc);
                    if (use_andn_tc) jit.vpandn_rr(rtc, dst_s, rt); // (~(t ^ c)) & t == t & c!
                    else             jit.vpand_rr(rtc, rt, rc);

                    keep &= ~(1u << rc);
                    int dst_c = (p_ab != -1) ? pick_reg(keep, p) : rab;
                    jit.vpor_rr(dst_c, rab, rtc);

                    bind_out(dst_s, p);
                    bind_out(dst_c, p + 1);
                    if (p_t != -1)  bind_out(rt, p_t);
                    if (p_ab != -1) bind_out(rab, p_ab);
                    if (p_tc != -1) bind_out(rtc, p_tc);

                    cleanup_input(nd.a, nd.nu_a);
                    cleanup_input(nd.b, nd.nu_b);
                    cleanup_input(nd.c, nd.nu_c);

                    emit_sinks_for_gate(p, dst_s);
                    emit_sinks_for_gate(p + 1, dst_c);
                    if (p_t != -1)  emit_sinks_for_gate(p_t, rt);
                    if (p_ab != -1) emit_sinks_for_gate(p_ab, rab);
                    if (p_tc != -1) emit_sinks_for_gate(p_tc, rtc);

                    if (reg_nu[dst_s] == INF_USE) reg_node[dst_s] = -1;
                    if (reg_nu[dst_c] == INF_USE) reg_node[dst_c] = -1;
                    if (p_t != -1  && reg_nu[rt] == INF_USE)  reg_node[rt] = -1;
                    if (p_ab != -1 && reg_nu[rab] == INF_USE) reg_node[rab] = -1;
                    if (p_tc != -1 && reg_nu[rtc] == INF_USE) reg_node[rtc] = -1;
                }
                p = p_end;
                continue;
            }

            if (nd.op == OP_HA) {
                int a = nd.a, b = nd.b, nua = nd.nu_a, nub = nd.nu_b;
                if (find_reg(a) == -1 && find_reg(b) != -1) { std::swap(a, b); std::swap(nua, nub); }
                int ra = ensure_in_reg(a, nua, pinned, p);
                int cnub = map_chunk_nu(b, nub);
                bool b_byp = (find_reg(b) == -1 && is_in_mem(b) && cnub >= bypass_horizon(pinned, p));
                int rb = b_byp ? SCRATCH_REG : ensure_in_reg(b, nub, pinned, p);
                if (b_byp) jit.vmov_load(SCRATCH_REG, get_mem_slot(b));
                // (~(a ^ b)) & a == a & b! So `rb` is NOT needed after `dst_s = ra ^ rb`, allowing `dst_s` to reuse `rb` in-place when `rb` dies!
                uint32_t keep = (1u << ra);
                int dst_s = pick_reg(keep, p);
                jit.vpxor_rr(dst_s, ra, rb);
                int dst_c = pick_reg(1u << dst_s, p);
                jit.vpandn_rr(dst_c, dst_s, ra);

                int cnu_s = map_chunk_nu(u_out, nd.nu_out);
                int cnu_c = map_chunk_nu(baseNode + p + 1, sched[p + 1].nu_out);
                reg_node[dst_s] = u_out;            reg_nu[dst_s] = cnu_s;
                reg_node[dst_c] = baseNode + p + 1; reg_nu[dst_c] = cnu_c;

                cleanup_input(a, nua);
                cleanup_input(b, nub);

                emit_sinks_for_gate(p, dst_s);
                emit_sinks_for_gate(p + 1, dst_c);

                if (cnu_s == INF_USE) reg_node[dst_s] = -1;
                if (cnu_c == INF_USE) reg_node[dst_c] = -1;
                p++;
                continue;
            }

            auto should_byp = [&](int u, int raw_nu, int r_existing, uint32_t pin_m) -> bool {
                if (r_existing != -1 || !is_in_mem(u)) return false;
                int cnu = map_chunk_nu(u, raw_nu);
                if (cnu == INF_USE) return true;
                return cnu >= bypass_horizon(pin_m, p);
            };

            int dst_r = -1;
            if (nd.op == OP_AND || nd.op == OP_OR || nd.op == OP_XOR) {
                uint8_t opc = (nd.op == OP_AND) ? 0xDB : ((nd.op == OP_OR) ? 0xEB : 0xEF);
                int a = nd.a, b = nd.b, nua = nd.nu_a, nub = nd.nu_b;
                int ra0 = find_reg(a), rb0 = find_reg(b);
                if (ra0 == -1 && rb0 != -1) { std::swap(a, b); std::swap(nua, nub); std::swap(ra0, rb0); }
                if (ra0 != -1) {
                    reg_nu[ra0] = map_chunk_nu(a, nua);
                    pinned |= (1u << ra0);
                    if (should_byp(b, nub, rb0, pinned)) {
                        dst_r = pick_reg(0, p);
                        jit.emit_vex_slot(opc, dst_r, ra0, get_mem_slot(b));
                    } else {
                        int rb = ensure_in_reg(b, nub, pinned, p);
                        dst_r = pick_reg(0, p);
                        jit.emit_vex_rr(opc, dst_r, ra0, rb);
                    }
                } else {
                    int ca = map_chunk_nu(a, nua), cb = map_chunk_nu(b, nub);
                    if (ca > cb) { std::swap(a, b); std::swap(nua, nub); std::swap(ca, cb); }
                    if (ca >= bypass_horizon(0, p)) {
                        dst_r = pick_reg(0, p);
                        jit.vmov_load(SCRATCH_REG, get_mem_slot(a));
                        jit.emit_vex_slot(opc, dst_r, SCRATCH_REG, get_mem_slot(b));
                    } else {
                        int ra = ensure_in_reg(a, nua, pinned, p);
                        if (should_byp(b, nub, -1, pinned)) {
                            dst_r = pick_reg(0, p);
                            jit.emit_vex_slot(opc, dst_r, ra, get_mem_slot(b));
                        } else {
                            int rb = ensure_in_reg(b, nub, pinned, p);
                            dst_r = pick_reg(0, p);
                            jit.emit_vex_rr(opc, dst_r, ra, rb);
                        }
                    }
                }
            } else if (nd.op == OP_ANDN) {
                int ra0 = find_reg(nd.a), rb0 = find_reg(nd.b);
                if (should_byp(nd.a, nd.nu_a, ra0, 0)) {
                    if (should_byp(nd.b, nd.nu_b, rb0, 0)) {
                        dst_r = pick_reg(0, p);
                        jit.vmov_load(SCRATCH_REG, get_mem_slot(nd.a));
                        jit.vpandn_rm(dst_r, SCRATCH_REG, get_mem_slot(nd.b));
                    } else {
                        int rb = ensure_in_reg(nd.b, nd.nu_b, pinned, p);
                        dst_r = pick_reg(0, p);
                        jit.vmov_load(SCRATCH_REG, get_mem_slot(nd.a));
                        jit.vpandn_rr(dst_r, SCRATCH_REG, rb);
                    }
                } else {
                    int ra = ensure_in_reg(nd.a, nd.nu_a, pinned, p);
                    if (should_byp(nd.b, nd.nu_b, rb0, pinned)) {
                        dst_r = pick_reg(0, p);
                        jit.vpandn_rm(dst_r, ra, get_mem_slot(nd.b));
                    } else {
                        int rb = ensure_in_reg(nd.b, nd.nu_b, pinned, p);
                        dst_r = pick_reg(0, p);
                        jit.vpandn_rr(dst_r, ra, rb);
                    }
                }
            } else if (nd.op == OP_MUX0) {
                int rs0 = find_reg(nd.a);
                bool s_byp = should_byp(nd.a, nd.nu_a, rs0, 0);
                int rs = s_byp ? -1 : ensure_in_reg(nd.a, nd.nu_a, pinned, p);
                int ra0 = find_reg(nd.b);
                bool a_mem = should_byp(nd.b, nd.nu_b, ra0, pinned);
                int ra = a_mem ? -1 : ensure_in_reg(nd.b, nd.nu_b, pinned, p);
                int rb0 = find_reg(nd.c);
                bool b_mem = should_byp(nd.c, nd.nu_c, rb0, pinned);
                int rb = b_mem ? -1 : ensure_in_reg(nd.c, nd.nu_c, pinned, p);
                if (s_byp) {
                    uint32_t keep = (!b_mem && rb >= 0) ? (1u << rb) : 0u;
                    dst_r = pick_reg(keep, p);
                    jit.vmov_load(SCRATCH_REG, get_mem_slot(nd.a));
                    if (a_mem) jit.vpandn_rm(dst_r, SCRATCH_REG, get_mem_slot(nd.b));
                    else       jit.vpandn_rr(dst_r, SCRATCH_REG, ra);
                    if (b_mem) jit.vpand_rm(SCRATCH_REG, SCRATCH_REG, get_mem_slot(nd.c));
                    else       jit.vpand_rr(SCRATCH_REG, SCRATCH_REG, rb);
                    jit.vpor_rr(dst_r, dst_r, SCRATCH_REG);
                } else {
                    dst_r = pick_reg(0, p);
                    if (a_mem) jit.vpandn_rm(SCRATCH_REG, rs, get_mem_slot(nd.b));
                    else       jit.vpandn_rr(SCRATCH_REG, rs, ra);
                    if (b_mem) jit.vpand_rm(dst_r, rs, get_mem_slot(nd.c));
                    else       jit.vpand_rr(dst_r, rs, rb);
                    jit.vpor_rr(dst_r, SCRATCH_REG, dst_r);
                }
            } else {
                auto has_free_unpinned = [&](uint32_t pm) -> bool {
                    #pragma GCC unroll 15
                    for (int r = 0; r < NUM_REGS; r++) {
                        if (!((pm >> r) & 1) && (reg_node[r] == -1 || reg_nu[r] == INF_USE)) return true;
                    }
                    return false;
                };
                int rs0 = find_reg(nd.a);
                bool s_byp = should_byp(nd.a, nd.nu_a, rs0, 0);
                if (!s_byp) {
                    int rs = ensure_in_reg(nd.a, nd.nu_a, pinned, p);
                    int ra0 = find_reg(nd.b);
                    bool a_mem = should_byp(nd.b, nd.nu_b, ra0, pinned);
                    int ra = a_mem ? -1 : ensure_in_reg(nd.b, nd.nu_b, pinned, p);
                    int rb0 = find_reg(nd.c);
                    if (rb0 == -1 && is_in_mem(nd.c) && map_chunk_nu(nd.c, nd.nu_c) == INF_USE && !has_free_unpinned(pinned)) {
                        jit.vmov_load(SCRATCH_REG, get_mem_slot(nd.c));
                        jit.vpandn_rr(SCRATCH_REG, SCRATCH_REG, rs);
                        dst_r = pick_reg(0, p);
                        if (a_mem) jit.vpandn_rm(dst_r, rs, get_mem_slot(nd.b));
                        else       jit.vpandn_rr(dst_r, rs, ra);
                        jit.vpor_rr(dst_r, dst_r, SCRATCH_REG);
                    } else {
                        int rb = ensure_in_reg(nd.c, nd.nu_c, pinned, p);
                        dst_r = pick_reg(0, p);
                        if (a_mem) jit.vpandn_rm(SCRATCH_REG, rs, get_mem_slot(nd.b));
                        else       jit.vpandn_rr(SCRATCH_REG, rs, ra);
                        jit.vpandn_rr(dst_r, rb, rs);
                        jit.vpor_rr(dst_r, SCRATCH_REG, dst_r);
                    }
                } else {
                    int rb = ensure_in_reg(nd.c, nd.nu_c, pinned, p);
                    int ra0 = find_reg(nd.b);
                    bool a_mem = should_byp(nd.b, nd.nu_b, ra0, pinned);
                    int ra = a_mem ? -1 : ensure_in_reg(nd.b, nd.nu_b, pinned, p);
                    dst_r = pick_reg(1u << rb, p);
                    jit.vmov_load(SCRATCH_REG, get_mem_slot(nd.a));
                    if (a_mem) jit.vpandn_rm(dst_r, SCRATCH_REG, get_mem_slot(nd.b));
                    else       jit.vpandn_rr(dst_r, SCRATCH_REG, ra);
                    jit.vpandn_rr(SCRATCH_REG, rb, SCRATCH_REG);
                    jit.vpor_rr(dst_r, dst_r, SCRATCH_REG);
                }
            }

            int cnu_out = map_chunk_nu(u_out, nd.nu_out);
            reg_node[dst_r] = u_out;
            reg_nu[dst_r] = cnu_out;

            cleanup_input(nd.a, nd.nu_a);
            cleanup_input(nd.b, nd.nu_b);
            if (nd.op >= OP_MUX0) cleanup_input(nd.c, nd.nu_c);

            emit_sinks_for_gate(p, dst_r);

            if (cnu_out == INF_USE) {
                reg_node[dst_r] = -1;
                reg_nu[dst_r] = INF_USE;
            }
        }

        jit.ensure_space(512);
        for (int r = 0; r < NUM_REGS; r++) {
            int w = reg_node[r];
            if (w >= baseNode + Lc && cross_slot[w - baseNode] != -1 && !loc_in_mem[w - (baseNode + Lc)]) {
                jit.vmov_store(cross_slot[w - baseNode], r);
                loc_in_mem[w - (baseNode + Lc)] = 1;
            }
        }

        jit.emit_epilogue();
        chunk_warm_spills[c_idx] = max_warm_used;
    }

    int max_warm = 0;
    size_t total_code_bytes = 0;
    std::vector<size_t> chunk_code_off(numChunks, 0);
    for (int c_idx = 0; c_idx < numChunks; c_idx++) {
        max_warm = std::max(max_warm, chunk_warm_spills[c_idx]);
        chunk_code_off[c_idx] = total_code_bytes;
        total_code_bytes += (chunk_jits[c_idx].byte_size() + 63) & ~size_t(63);
    }

    ExecutableArena& exec_arena = G_EXEC_ARENA;
    using JitFunc = void (*)(void*);
    std::vector<JitFunc> chunk_fns(numChunks, nullptr);
    uint8_t* base_exec = nullptr;
    if (numChunks > 0) {
        base_exec = exec_arena.alloc_total(total_code_bytes);
        if (!base_exec) std::abort();
    }
    const int numO4 = O >> 2;
    std::vector<uint64_t> weights((size_t)T * O);
    std::vector<uint64_t> weights_nib((size_t)T * numO4 * 4);
    #pragma omp parallel if(numChunks > 1 || T * O >= 1024)
    {
        #pragma omp for schedule(static) nowait
        for (int c_idx = 0; c_idx < numChunks; c_idx++) {
            uint8_t* dst = base_exec + chunk_code_off[c_idx];
            std::memcpy(dst, chunk_jits[c_idx].code.data(), chunk_jits[c_idx].byte_size());
            chunk_fns[c_idx] = reinterpret_cast<JitFunc>(dst);
        }
        #pragma omp for schedule(static)
        for (int t = 0; t < T; t++) {
        uint64_t base = (uint64_t)t * (uint64_t)O;
        uint64_t* w_row = &weights[(size_t)t * O];
        for (int j = 0; j < O; j++) w_row[j] = mix64(base + (uint64_t)j);
        for (int g = 0; g < numO4; g++) {
            uint64_t w0 = w_row[g * 4 + 0], w1 = w_row[g * 4 + 1], w2 = w_row[g * 4 + 2], w3 = w_row[g * 4 + 3];
            uint64_t* dst_p = &weights_nib[((size_t)t * numO4 + g) * 4];
            for (int q = 0; q < 4; q++) {
                uint64_t pack = 0;
                for (int b = 0; b < 16; b++) {
                    uint64_t nib = (w0 & 1ULL) | ((w1 & 1ULL) << 1) | ((w2 & 1ULL) << 2) | ((w3 & 1ULL) << 3);
                    pack |= (nib << (b * 4));
                    w0 >>= 1; w1 >>= 1; w2 >>= 1; w3 >>= 1;
                }
                dst_p[q] = pack;
            }
        }
        }
    }
    if (numChunks > 0) exec_arena.finalize();

    const int totalSlots = std::max(16, warm_spill_base + max_warm);
    const int numBatches = (M + 255) / 256;
    const int useThreads = std::max(1, std::min(numBatches, omp_get_max_threads()));
    G_SIM_ARENA.ensure_sim_pool(useThreads, (size_t)totalSlots, rf.active, rf.addr_banks.size(), false);

    auto extract_addrs_256 = [](const Vec256* buf, const int* sel_slots, int h, uint8_t out_addr[4][64]) {
        __m256i s[8];
        const __m256i z = _mm256_setzero_si256();
        for (int lv = 0; lv < h; lv++) s[lv] = buf[sel_slots[lv]].v;
        for (int lv = h; lv < 8; lv++) s[lv] = z;

        __m256i u0 = _mm256_unpacklo_epi8(s[0], s[1]), u1 = _mm256_unpackhi_epi8(s[0], s[1]);
        __m256i u2 = _mm256_unpacklo_epi8(s[2], s[3]), u3 = _mm256_unpackhi_epi8(s[2], s[3]);
        __m256i u4 = _mm256_unpacklo_epi8(s[4], s[5]), u5 = _mm256_unpackhi_epi8(s[4], s[5]);
        __m256i u6 = _mm256_unpacklo_epi8(s[6], s[7]), u7 = _mm256_unpackhi_epi8(s[6], s[7]);

        __m256i v0 = _mm256_unpacklo_epi16(u0, u2), v1 = _mm256_unpackhi_epi16(u0, u2);
        __m256i v2 = _mm256_unpacklo_epi16(u4, u6), v3 = _mm256_unpackhi_epi16(u4, u6);
        __m256i w0 = _mm256_unpacklo_epi32(v0, v2), w1 = _mm256_unpackhi_epi32(v0, v2);
        __m256i w2 = _mm256_unpacklo_epi32(v1, v3), w3 = _mm256_unpackhi_epi32(v1, v3);

        __m256i v4 = _mm256_unpacklo_epi16(u1, u3), v5 = _mm256_unpackhi_epi16(u1, u3);
        __m256i v6 = _mm256_unpacklo_epi16(u5, u7), v7 = _mm256_unpackhi_epi16(u5, u7);
        __m256i w4 = _mm256_unpacklo_epi32(v4, v6), w5 = _mm256_unpackhi_epi32(v4, v6);
        __m256i w6 = _mm256_unpacklo_epi32(v5, v7), w7 = _mm256_unpackhi_epi32(v5, v7);

        auto dump_sub = [](__m256i q0, __m256i q1, uint8_t dst[64]) {
            #pragma GCC unroll 8
        for (int bit = 7; bit >= 0; bit--) {
                uint32_t m0 = (uint32_t)_mm256_movemask_epi8(q0);
                uint32_t m1 = (uint32_t)_mm256_movemask_epi8(q1);
                dst[0 * 8 + bit] = (uint8_t)(m0);
                dst[1 * 8 + bit] = (uint8_t)(m0 >> 8);
                dst[2 * 8 + bit] = (uint8_t)(m0 >> 16);
                dst[3 * 8 + bit] = (uint8_t)(m0 >> 24);
                dst[4 * 8 + bit] = (uint8_t)(m1);
                dst[5 * 8 + bit] = (uint8_t)(m1 >> 8);
                dst[6 * 8 + bit] = (uint8_t)(m1 >> 16);
                dst[7 * 8 + bit] = (uint8_t)(m1 >> 24);
                q0 = _mm256_add_epi8(q0, q0);
                q1 = _mm256_add_epi8(q1, q1);
            }
        };
        dump_sub(_mm256_permute2x128_si256(w0, w1, 0x20), _mm256_permute2x128_si256(w2, w3, 0x20), out_addr[0]);
        dump_sub(_mm256_permute2x128_si256(w4, w5, 0x20), _mm256_permute2x128_si256(w6, w7, 0x20), out_addr[1]);
        dump_sub(_mm256_permute2x128_si256(w0, w1, 0x31), _mm256_permute2x128_si256(w2, w3, 0x31), out_addr[2]);
        dump_sub(_mm256_permute2x128_si256(w4, w5, 0x31), _mm256_permute2x128_si256(w6, w7, 0x31), out_addr[3]);
    };

    #pragma omp parallel num_threads(useThreads) if(numBatches > 1)
    {
        const int tid = omp_get_thread_num();
        Vec256* buf = G_SIM_ARENA.thread_buf(tid);

        const int rf_R = rf.active ? rf.R : 0;
        const int rf_W = rf.active ? rf.W : 0;
        const int rf_stride = 1;
        void* rf_raw = rf.active ? G_SIM_ARENA.thread_rf_reg(tid) : nullptr;
        uint16_t* rf16_reg = static_cast<uint16_t*>(rf_raw);
        uint32_t* rf32_reg = static_cast<uint32_t*>(rf_raw);
        uint64_t* rf64_reg = static_cast<uint64_t*>(rf_raw);
        uint8_t* bank_addrs = rf.active ? G_SIM_ARENA.thread_bank_addrs(tid) : nullptr;

        // Precompute lane stride vectors for AVX2 vpgatherdd / vpgatherdq!
        const __m256i stride8_vec = _mm256_setr_epi32(
            0 * rf_stride, 1 * rf_stride, 2 * rf_stride, 3 * rf_stride,
            4 * rf_stride, 5 * rf_stride, 6 * rf_stride, 7 * rf_stride
        );
        const __m256i step8_vec = _mm256_set1_epi32(8 * rf_stride);
        const __m256i stride4_64 = _mm256_setr_epi64x(
            0LL * rf_stride, 1LL * rf_stride, 2LL * rf_stride, 3LL * rf_stride
        );
        const __m256i step4_64 = _mm256_set1_epi64x(4LL * rf_stride);
        const __m256i mask16_lo = _mm256_set1_epi32(0x0000FFFF);
        const __m256i fix_pack32 = _mm256_setr_epi32(0, 4, 1, 5, 2, 6, 3, 7);
        const __m256i fix_pack64 = _mm256_setr_epi32(0, 2, 4, 6, 1, 3, 5, 7);

        Vec256 H_plane[64];
        const __m256i zero = _mm256_setzero_si256();
        const __m256i ones = _mm256_set1_epi64x(-1LL);
        const int pseudoSlotBase = PI_SLOT_BASE + I + F;

        #pragma omp for schedule(static)
        for (int b = 0; b < numBatches; b++) {
            int m0 = b * 256;
            int cnt = std::min(256, M - m0);

            uint64_t rng[256];
            for (int lane = 0; lane < cnt; lane++) rng[lane] = mix64(c.seed ^ (uint64_t)(m0 + lane));
            for (int lane = cnt; lane < 256; lane++) rng[lane] = 0;

            buf[0].v = zero;
            buf[1].v = ones;
            for (int i = 0; i < I + F + numRfPseudoInputs; i++) buf[PI_SLOT_BASE + i].v = zero;
            if (rf.active) {
                std::memset(rf_raw, 0, (size_t)4 * rf_R * 64 * (rf_W >> 3));
            }
            for (int bit = 0; bit < 64; bit++) H_plane[bit].v = zero;

            for (int t = 0; t < T; t++) {
                // Step 1: Primary Inputs (using 32B vector stores to avoid store-forwarding stalls!)
                alignas(32) uint64_t blk[4][64];
                for (int sub = 0; sub < 4; sub++) {
                    int base_lane = sub * 64;
                    if (base_lane < cnt) {
                        int lim = std::min(64, cnt - base_lane);
                        if (lim == 64) {
                            for (int l = 0; l < 64; l += 4) {
                                uint64_t x0 = splitmix64_next(&rng[base_lane + l]);
                                uint64_t x1 = splitmix64_next(&rng[base_lane + l + 1]);
                                uint64_t x2 = splitmix64_next(&rng[base_lane + l + 2]);
                                uint64_t x3 = splitmix64_next(&rng[base_lane + l + 3]);
                                _mm256_store_si256((__m256i*)(&blk[sub][l]), _mm256_set_epi64x((long long)x3, (long long)x2, (long long)x1, (long long)x0));
                            }
                        } else {
                            for (int l = 0; l < lim; l++) blk[sub][l] = splitmix64_next(&rng[base_lane + l]);
                            for (int l = lim; l < 64; l++) blk[sub][l] = 0;
                        }
                        transpose64x64(blk[sub]);
                    } else {
                        std::memset(blk[sub], 0, sizeof(blk[sub]));
                    }
                }
                int pi_lim = std::min(I, 64);
                if (pi_lim == 64) {
                    scatter_planes_to_buf(&buf[PI_SLOT_BASE], blk, 64);
                } else {
                    for (int i = 0; i < pi_lim; i++) {
                        buf[PI_SLOT_BASE + i].v = _mm256_set_epi64x(
                            (long long)blk[3][i], (long long)blk[2][i],
                            (long long)blk[1][i], (long long)blk[0][i]
                        );
                    }
                }
                for (int i = pi_lim; i < I; i++) buf[PI_SLOT_BASE + i].v = zero;

                // Step 1b: Direct GPR->YMM L1D RegFile Read Ports (ZERO microcoded vpgather, ZERO pseudo_planes buffer!)
                if (rf.active && t > 0) {
                    const int numBanks = (int)rf.addr_banks.size();
                    for (int bi = 0; bi < numBanks; bi++) {
                        uint8_t (*dst)[64] = reinterpret_cast<uint8_t (*)[64]>(&bank_addrs[(size_t)bi * 256]);
                        extract_addrs_256(buf, rf.addr_banks[bi].sel_slots, rf.addr_banks[bi].h, dst);
                    }

                    uint64_t planes[4][64];
                    if (rf_W == 16) {
                        for (const auto& grp : rf.read_groups) {
                            const uint8_t amask = (uint8_t)((1u << grp.h) - 1u);
                            const int rbase = grp.r_base;
                            if (grp.full_word) {
                                const bool exact_h = (grp.h == rf.addr_banks[grp.addr_bank_id].h);
                                for (int sub = 0; sub < 4; sub++) {
                                    const uint16_t* base = &rf16_reg[((size_t)sub * rf_R + rbase) * 64];
                                    const uint8_t* ad = &bank_addrs[(size_t)grp.addr_bank_id * 256 + (size_t)sub * 64];
                                    __m256i w[4];
                                    if (exact_h) {
                                        #pragma GCC unroll 4
                                        for (int k = 0; k < 4; k++) {
                                            const int l0 = k * 16;
                                            auto pack4 = [&](int o) -> long long {
                                                uint64_t v0 = base[((size_t)ad[l0 + o + 0] << 6) + (l0 + o + 0)];
                                                uint64_t v1 = base[((size_t)ad[l0 + o + 1] << 6) + (l0 + o + 1)];
                                                uint64_t v2 = base[((size_t)ad[l0 + o + 2] << 6) + (l0 + o + 2)];
                                                uint64_t v3 = base[((size_t)ad[l0 + o + 3] << 6) + (l0 + o + 3)];
                                                return (long long)(v0 | (v1 << 16) | (v2 << 32) | (v3 << 48));
                                            };
                                            w[k] = _mm256_setr_epi64x(pack4(0), pack4(4), pack4(8), pack4(12));
                                        }
                                    } else {
                                        #pragma GCC unroll 4
                                        for (int k = 0; k < 4; k++) {
                                            const int l0 = k * 16;
                                            auto pack4 = [&](int o) -> long long {
                                                uint64_t v0 = base[((size_t)(ad[l0 + o + 0] & amask) << 6) + (l0 + o + 0)];
                                                uint64_t v1 = base[((size_t)(ad[l0 + o + 1] & amask) << 6) + (l0 + o + 1)];
                                                uint64_t v2 = base[((size_t)(ad[l0 + o + 2] & amask) << 6) + (l0 + o + 2)];
                                                uint64_t v3 = base[((size_t)(ad[l0 + o + 3] & amask) << 6) + (l0 + o + 3)];
                                                return (long long)(v0 | (v1 << 16) | (v2 << 32) | (v3 << 48));
                                            };
                                            w[k] = _mm256_setr_epi64x(pack4(0), pack4(4), pack4(8), pack4(12));
                                        }
                                    }
                                    transpose64x16_ymm(w[0], w[1], w[2], w[3], planes[sub]);
                                }
                                scatter_planes_to_buf(&buf[grp.full_slot_base], planes, 16);
                            } else {
                                __m256i w_sub[4][4];
                                for (int sub = 0; sub < 4; sub++) {
                                    const uint16_t* base = &rf16_reg[((size_t)sub * rf_R + rbase) * 64];
                                    const uint8_t* ad = &bank_addrs[(size_t)grp.addr_bank_id * 256 + (size_t)sub * 64];
                                    for (int k = 0; k < 4; k++) {
                                        const int l0 = k * 16;
                                        auto pack4 = [&](int o) -> long long {
                                            uint64_t v0 = base[((size_t)(ad[l0 + o + 0] & amask) << 6) + (l0 + o + 0)];
                                            uint64_t v1 = base[((size_t)(ad[l0 + o + 1] & amask) << 6) + (l0 + o + 1)];
                                            uint64_t v2 = base[((size_t)(ad[l0 + o + 2] & amask) << 6) + (l0 + o + 2)];
                                            uint64_t v3 = base[((size_t)(ad[l0 + o + 3] & amask) << 6) + (l0 + o + 3)];
                                            return (long long)(v0 | (v1 << 16) | (v2 << 32) | (v3 << 48));
                                        };
                                        w_sub[sub][k] = _mm256_setr_epi64x(pack4(0), pack4(4), pack4(8), pack4(12));
                                    }
                                }
                                for (const auto& bt : grp.bit_targets) {
                                    __m256i bm = _mm256_set1_epi16((short)(1u << bt.first));
                                    uint64_t pl[4];
                                    for (int sub = 0; sub < 4; sub++) {
                                        __m256i c0 = _mm256_cmpeq_epi16(_mm256_and_si256(w_sub[sub][0], bm), bm);
                                        __m256i c1 = _mm256_cmpeq_epi16(_mm256_and_si256(w_sub[sub][1], bm), bm);
                                        __m256i c2 = _mm256_cmpeq_epi16(_mm256_and_si256(w_sub[sub][2], bm), bm);
                                        __m256i c3 = _mm256_cmpeq_epi16(_mm256_and_si256(w_sub[sub][3], bm), bm);
                                        __m256i p01 = _mm256_permute4x64_epi64(_mm256_packs_epi16(c0, c1), 0xD8);
                                        __m256i p23 = _mm256_permute4x64_epi64(_mm256_packs_epi16(c2, c3), 0xD8);
                                        pl[sub] = (uint64_t)(uint32_t)_mm256_movemask_epi8(p01) | ((uint64_t)(uint32_t)_mm256_movemask_epi8(p23) << 32);
                                    }
                                    buf[bt.second].v = _mm256_set_epi64x((long long)pl[3], (long long)pl[2], (long long)pl[1], (long long)pl[0]);
                                }
                            }
                        }
                    } else if (rf_W == 32) {
                        for (const auto& grp : rf.read_groups) {
                            const uint8_t amask = (uint8_t)((1u << grp.h) - 1u);
                            const int rbase = grp.r_base;
                            if (grp.full_word) {
                                const bool exact_h = (grp.h == rf.addr_banks[grp.addr_bank_id].h);
                                for (int sub = 0; sub < 4; sub++) {
                                    const uint32_t* base = &rf32_reg[((size_t)sub * rf_R + rbase) * 64];
                                    const uint8_t* ad = &bank_addrs[(size_t)grp.addr_bank_id * 256 + (size_t)sub * 64];
                                    __m256i d[8];
                                    if (exact_h) {
                                        #pragma GCC unroll 8
                                        for (int k = 0; k < 8; k++) {
                                            const int l0 = k * 8;
                                            auto pack2 = [&](int o) -> long long {
                                                uint64_t v0 = base[((size_t)ad[l0 + o + 0] << 6) + (l0 + o + 0)];
                                                uint64_t v1 = base[((size_t)ad[l0 + o + 1] << 6) + (l0 + o + 1)];
                                                return (long long)(v0 | (v1 << 32));
                                            };
                                            d[k] = _mm256_setr_epi64x(pack2(0), pack2(2), pack2(4), pack2(6));
                                        }
                                    } else {
                                        #pragma GCC unroll 8
                                        for (int k = 0; k < 8; k++) {
                                            const int l0 = k * 8;
                                            auto pack2 = [&](int o) -> long long {
                                                uint64_t v0 = base[((size_t)(ad[l0 + o + 0] & amask) << 6) + (l0 + o + 0)];
                                                uint64_t v1 = base[((size_t)(ad[l0 + o + 1] & amask) << 6) + (l0 + o + 1)];
                                                return (long long)(v0 | (v1 << 32));
                                            };
                                            d[k] = _mm256_setr_epi64x(pack2(0), pack2(2), pack2(4), pack2(6));
                                        }
                                    }
                                    transpose64x32_ymm(d, planes[sub]);
                                }
                                scatter_planes_to_buf(&buf[grp.full_slot_base], planes, 32);
                            } else {
                                __m256i d_sub[4][8];
                                for (int sub = 0; sub < 4; sub++) {
                                    const uint32_t* base = &rf32_reg[((size_t)sub * rf_R + rbase) * 64];
                                    const uint8_t* ad = &bank_addrs[(size_t)grp.addr_bank_id * 256 + (size_t)sub * 64];
                                    for (int k = 0; k < 8; k++) {
                                        const int l0 = k * 8;
                                        auto pack2 = [&](int o) -> long long {
                                            uint64_t v0 = base[((size_t)(ad[l0 + o + 0] & amask) << 6) + (l0 + o + 0)];
                                            uint64_t v1 = base[((size_t)(ad[l0 + o + 1] & amask) << 6) + (l0 + o + 1)];
                                            return (long long)(v0 | (v1 << 32));
                                        };
                                        d_sub[sub][k] = _mm256_setr_epi64x(pack2(0), pack2(2), pack2(4), pack2(6));
                                    }
                                }
                                for (const auto& bt : grp.bit_targets) {
                                    __m256i bm = _mm256_set1_epi32((int)(1u << bt.first));
                                    auto pack32 = [&](const __m256i* p) -> uint32_t {
                                        __m256i c0 = _mm256_cmpeq_epi32(_mm256_and_si256(p[0], bm), bm);
                                        __m256i c1 = _mm256_cmpeq_epi32(_mm256_and_si256(p[1], bm), bm);
                                        __m256i c2 = _mm256_cmpeq_epi32(_mm256_and_si256(p[2], bm), bm);
                                        __m256i c3 = _mm256_cmpeq_epi32(_mm256_and_si256(p[3], bm), bm);
                                        __m256i b03 = _mm256_permutevar8x32_epi32(_mm256_packs_epi16(_mm256_packs_epi32(c0, c1), _mm256_packs_epi32(c2, c3)), fix_pack32);
                                        return (uint32_t)_mm256_movemask_epi8(b03);
                                    };
                                    uint64_t pl[4];
                                    for (int sub = 0; sub < 4; sub++) pl[sub] = (uint64_t)pack32(d_sub[sub]) | ((uint64_t)pack32(d_sub[sub] + 4) << 32);
                                    buf[bt.second].v = _mm256_set_epi64x((long long)pl[3], (long long)pl[2], (long long)pl[1], (long long)pl[0]);
                                }
                            }
                        }
                    } else {
                        for (const auto& grp : rf.read_groups) {
                            const uint8_t amask = (uint8_t)((1u << grp.h) - 1u);
                            const int rbase = grp.r_base;
                            if (grp.full_word) {
                                const bool exact_h = (grp.h == rf.addr_banks[grp.addr_bank_id].h);
                                for (int sub = 0; sub < 4; sub++) {
                                    const uint64_t* base = &rf64_reg[((size_t)sub * rf_R + rbase) * 64];
                                    const uint8_t* ad = &bank_addrs[(size_t)grp.addr_bank_id * 256 + (size_t)sub * 64];
                                    __m256i q[16];
                                    if (exact_h) {
                                        #pragma GCC unroll 16
                                        for (int k = 0; k < 16; k++) {
                                            const int l0 = k * 4;
                                            q[k] = _mm256_setr_epi64x(
                                                (long long)base[((size_t)ad[l0 + 0] << 6) + (l0 + 0)],
                                                (long long)base[((size_t)ad[l0 + 1] << 6) + (l0 + 1)],
                                                (long long)base[((size_t)ad[l0 + 2] << 6) + (l0 + 2)],
                                                (long long)base[((size_t)ad[l0 + 3] << 6) + (l0 + 3)]
                                            );
                                        }
                                    } else {
                                        #pragma GCC unroll 16
                                        for (int k = 0; k < 16; k++) {
                                            const int l0 = k * 4;
                                            q[k] = _mm256_setr_epi64x(
                                                (long long)base[((size_t)(ad[l0 + 0] & amask) << 6) + (l0 + 0)],
                                                (long long)base[((size_t)(ad[l0 + 1] & amask) << 6) + (l0 + 1)],
                                                (long long)base[((size_t)(ad[l0 + 2] & amask) << 6) + (l0 + 2)],
                                                (long long)base[((size_t)(ad[l0 + 3] & amask) << 6) + (l0 + 3)]
                                            );
                                        }
                                    }
                                    transpose64x64_ymm(q, planes[sub]);
                                }
                                scatter_planes_to_buf(&buf[grp.full_slot_base], planes, 64);
                            } else {
                                // Fast single-bit/few-bit extraction without 16x vpgatherdq!
                                uint64_t words_sub[4][64];
                                for (int sub = 0; sub < 4; sub++) {
                                    const uint64_t* base = &rf64_reg[((size_t)sub * rf_R + rbase) * 64];
                                    const uint8_t* ad = &bank_addrs[(size_t)grp.addr_bank_id * 256 + (size_t)sub * 64];
                                    for (int l = 0; l < 64; l++) words_sub[sub][l] = base[((size_t)(ad[l] & amask) << 6) + l];
                                }
                                for (const auto& bt : grp.bit_targets) {
                                    __m256i bm = _mm256_set1_epi64x((long long)(1ULL << bt.first));
                                    auto pack64_32 = [&](const uint64_t* ws) -> uint32_t {
                                        auto pair8 = [&](int off) -> __m256i {
                                            __m256i a = _mm256_loadu_si256((const __m256i*)(ws + off));
                                            __m256i b = _mm256_loadu_si256((const __m256i*)(ws + off + 4));
                                            __m256i ca = _mm256_cmpeq_epi64(_mm256_and_si256(a, bm), bm);
                                            __m256i cb = _mm256_cmpeq_epi64(_mm256_and_si256(b, bm), bm);
                                            return _mm256_permute2x128_si256(_mm256_permutevar8x32_epi32(ca, fix_pack64),
                                                                             _mm256_permutevar8x32_epi32(cb, fix_pack64), 0x20);
                                        };
                                        __m256i b03 = _mm256_permutevar8x32_epi32(
                                            _mm256_packs_epi16(_mm256_packs_epi32(pair8(0), pair8(8)),
                                                               _mm256_packs_epi32(pair8(16), pair8(24))), fix_pack32);
                                        return (uint32_t)_mm256_movemask_epi8(b03);
                                    };
                                    uint64_t pl[4];
                                    for (int sub = 0; sub < 4; sub++) pl[sub] = (uint64_t)pack64_32(words_sub[sub]) | ((uint64_t)pack64_32(words_sub[sub] + 32) << 32);
                                    buf[bt.second].v = _mm256_set_epi64x((long long)pl[3], (long long)pl[2], (long long)pl[1], (long long)pl[0]);
                                }
                            }
                        }
                    }
                }

                // Step 2: Run JIT-compiled chunks + direct copies
                for (int c_idx = 0; c_idx < numChunks; c_idx++) {
                    chunk_fns[c_idx](buf + 4);
                }
                for (const auto& dc : direct_copies) {
                    int u = dc.second >> 1, inv = dc.second & 1;
                    int src_slot = (u == 0) ? 0 : ((PI_SLOT_BASE - 1) + u);
                    __m256i v = buf[src_slot].v;
                    if (inv) v = _mm256_xor_si256(v, ones);
                    buf[dc.first].v = v;
                }

                // Step 3: Accumulate Primary Outputs using 4-wide Four-Russians
                const uint64_t* w_row = &weights[(size_t)t * O];
                int j = 0;
                for (; j + 4 <= O; j += 4) {
                    __m256i comb[16];
                    comb[0] = zero;
                    __m256i v0 = buf[out_base + j].v;
                    __m256i v1 = buf[out_base + j + 1].v;
                    __m256i v2 = buf[out_base + j + 2].v;
                    __m256i v3 = buf[out_base + j + 3].v;
                    comb[1] = v0; comb[2] = v1; comb[3] = _mm256_xor_si256(v0, v1);
                    comb[4] = v2;
                    comb[5] = _mm256_xor_si256(comb[1], v2);
                    comb[6] = _mm256_xor_si256(comb[2], v2);
                    comb[7] = _mm256_xor_si256(comb[3], v2);
                    comb[8] = v3;
                    for (int m = 1; m < 8; m++) comb[8 + m] = _mm256_xor_si256(comb[m], v3);

                    const uint64_t* wp = &weights_nib[((size_t)t * numO4 + (j >> 2)) * 4];
                    for (int q = 0; q < 4; q++) {
                        uint64_t pk = wp[q];
                        Vec256* hp = &H_plane[q * 16];
                        for (int b_in = 0; b_in < 16; b_in += 4) {
                            hp[b_in + 0].v = _mm256_xor_si256(hp[b_in + 0].v, comb[pk & 15ULL]);
                            hp[b_in + 1].v = _mm256_xor_si256(hp[b_in + 1].v, comb[(pk >> 4) & 15ULL]);
                            hp[b_in + 2].v = _mm256_xor_si256(hp[b_in + 2].v, comb[(pk >> 8) & 15ULL]);
                            hp[b_in + 3].v = _mm256_xor_si256(hp[b_in + 3].v, comb[(pk >> 12) & 15ULL]);
                            pk >>= 16;
                        }
                    }
                }
                for (; j < O; j++) {
                    __m256i vj = buf[out_base + j].v;
                    uint64_t w = w_row[j];
                    for (int bit = 0; bit < 64; bit++) {
                        if ((w >> bit) & 1ULL) H_plane[bit].v = _mm256_xor_si256(H_plane[bit].v, vj);
                    }
                }

                // Step 4: Update Flip-Flops
                if (t + 1 < T) {
                    const int n_stg = (int)staged_ff_dst.size();
                    const int* stg_dst_ptr = staged_ff_dst.data();
                    for (int si = 0; si < n_stg; si++) {
                        buf[stg_dst_ptr[si]].v = buf[staged_ff_base + si].v;
                    }
                    if (rf.active) {
                        const int R = rf.R, W = rf.W, P = rf.P, K = rf.K;
                        uint64_t dirty_any[4] = {0, 0, 0, 0}; // bitmask of registers written in ANY sub!
                        uint64_t dirty_sub[4][4] = {{0}};
                        alignas(64) uint8_t waddrs[4][64];
                        alignas(32) uint64_t wdata_planes[4][64];

                        for (int p = 0; p < P; p++) {
                            uint64_t we_words[4];
                            _mm256_storeu_si256(reinterpret_cast<__m256i*>(we_words), buf[rf.we_slots[p]].v);
                            if ((we_words[0] | we_words[1] | we_words[2] | we_words[3]) == 0ULL) continue;

                            extract_addrs_256(buf, rf.waddr_slots[p].data(), K, waddrs);
                            gather_buf_to_planes(wdata_planes, &buf[rf.wdata_slot_base[p]], W);

                            for (int sub = 0; sub < 4; sub++) {
                                uint64_t mask = we_words[sub];
                                if (mask == 0ULL) continue;
                                uint64_t* wd_sub = wdata_planes[sub];

                                if (W == 16) {
                                    alignas(32) uint16_t wd16[64];
                                    transpose16x64_to_u16(wd_sub, wd16);
                                    uint16_t* reg_base  = &rf16_reg[(size_t)sub * R * 64];
                                    while (mask) {
                                        int l = __builtin_ctzll(mask);
                                        int r_idx = waddrs[sub][l];
                                        uint16_t val = wd16[l];
                                        reg_base[(size_t)r_idx * 64 + l] = val;
                                        dirty_sub[sub][r_idx >> 6] |= (1ULL << (r_idx & 63));
                                        dirty_any[r_idx >> 6] |= (1ULL << (r_idx & 63));
                                        mask &= mask - 1ULL;
                                    }
                                } else if (W == 32) {
                                    alignas(32) uint32_t wd32[64];
                                    transpose32x64_to_u32(wd_sub, wd32);
                                    uint32_t* reg_base  = &rf32_reg[(size_t)sub * R * 64];
                                    while (mask) {
                                        int l = __builtin_ctzll(mask);
                                        int r_idx = waddrs[sub][l];
                                        uint32_t val = wd32[l];
                                        reg_base[(size_t)r_idx * 64 + l] = val;
                                        dirty_sub[sub][r_idx >> 6] |= (1ULL << (r_idx & 63));
                                        dirty_any[r_idx >> 6] |= (1ULL << (r_idx & 63));
                                        mask &= mask - 1ULL;
                                    }
                                } else {
                                    transpose64x64(wd_sub);
                                    uint64_t* reg_base  = &rf64_reg[(size_t)sub * R * 64];
                                    while (mask) {
                                        int l = __builtin_ctzll(mask);
                                        int r_idx = waddrs[sub][l];
                                        uint64_t val = wd_sub[l];
                                        reg_base[(size_t)r_idx * 64 + l] = val;
                                        dirty_sub[sub][r_idx >> 6] |= (1ULL << (r_idx & 63));
                                        dirty_any[r_idx >> 6] |= (1ULL << (r_idx & 63));
                                        mask &= mask - 1ULL;
                                    }
                                }
                            }
                        }

                        // Sync dirty registers into buf[ff_slot_base + r*W ..]: skip buf pre-read when all 4 subs dirty, and write ONLY live bits!
                        for (int gw = 0; gw < ((R + 63) >> 6); gw++) {
                            uint64_t da = dirty_any[gw];
                            const uint64_t d_all4 = dirty_sub[0][gw] & dirty_sub[1][gw] & dirty_sub[2][gw] & dirty_sub[3][gw];
                            while (da) {
                                int bit_r = __builtin_ctzll(da);
                                da &= da - 1ULL;
                                int r_idx = (gw << 6) + bit_r;
                                uint64_t live_m = rf.reg_direct_mask[r_idx];
                                if (live_m == 0ULL) continue;
                                const int slot0 = ff_slot_base + r_idx * W;
                                uint64_t planes[4][64];
                                const uint64_t full_live = (W == 64) ? ~0ULL : ((1ULL << W) - 1ULL);
                                if ((d_all4 >> bit_r) & 1ULL) {
                                    for (int sub = 0; sub < 4; sub++) {
                                        if (W == 16) transpose64x16(&rf16_reg[((size_t)sub * R + r_idx) * 64], planes[sub]);
                                        else if (W == 32) transpose64x32(&rf32_reg[((size_t)sub * R + r_idx) * 64], planes[sub]);
                                        else transpose64x64_direct(&rf64_reg[((size_t)sub * R + r_idx) * 64], planes[sub]);
                                    }
                                    if (live_m == full_live) {
                                        scatter_planes_to_buf(&buf[slot0], planes, W);
                                    } else {
                                        while (live_m) {
                                            int bit = __builtin_ctzll(live_m);
                                            live_m &= live_m - 1ULL;
                                            buf[slot0 + bit].v = _mm256_set_epi64x((long long)planes[3][bit], (long long)planes[2][bit], (long long)planes[1][bit], (long long)planes[0][bit]);
                                        }
                                    }
                                } else {
                                    for (int sub = 0; sub < 4; sub++) {
                                        if ((dirty_sub[sub][gw] >> bit_r) & 1ULL) {
                                            if (W == 16) transpose64x16(&rf16_reg[((size_t)sub * R + r_idx) * 64], planes[sub]);
                                            else if (W == 32) transpose64x32(&rf32_reg[((size_t)sub * R + r_idx) * 64], planes[sub]);
                                            else transpose64x64_direct(&rf64_reg[((size_t)sub * R + r_idx) * 64], planes[sub]);
                                        }
                                    }
                                    while (live_m) {
                                        int bit = __builtin_ctzll(live_m);
                                        live_m &= live_m - 1ULL;
                                        alignas(32) uint64_t cur[4];
                                        _mm256_store_si256((__m256i*)cur, buf[slot0 + bit].v);
                                        for (int sub = 0; sub < 4; sub++) {
                                            if ((dirty_sub[sub][gw] >> bit_r) & 1ULL) cur[sub] = planes[sub][bit];
                                        }
                                        buf[slot0 + bit].v = _mm256_load_si256((const __m256i*)cur);
                                    }
                                }
                            }
                        }
                    }
                }
            }

            alignas(32) uint64_t out_blk[4][64];
            for (int bit = 0; bit < 64; bit++) {
                uint64_t tmp[4];
                _mm256_storeu_si256(reinterpret_cast<__m256i*>(tmp), H_plane[bit].v);
                out_blk[0][bit] = tmp[0]; out_blk[1][bit] = tmp[1];
                out_blk[2][bit] = tmp[2]; out_blk[3][bit] = tmp[3];
            }
            for (int sub = 0; sub < 4; sub++) {
                int base_lane = sub * 64;
                if (base_lane < cnt) {
                    transpose64x64(out_blk[sub]);
                    int lim = std::min(64, cnt - base_lane);
                    for (int l = 0; l < lim; l++) ans[m0 + base_lane + l] = out_blk[sub][l];
                }
            }
        }

    }

    return ans;
}
