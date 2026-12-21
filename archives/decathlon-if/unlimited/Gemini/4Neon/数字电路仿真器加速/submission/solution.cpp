#include <immintrin.h>
#include <omp.h>
#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

#include <algorithm>
#include <array>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <memory>
#include <vector>

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

namespace {

static inline uint64_t splitmix64_next(uint64_t* s) {
    uint64_t z = (*s += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}

static inline uint64_t mix64(uint64_t x) {
    return splitmix64_next(&x);
}

static inline void transpose64x64(uint64_t* a) {
    uint64_t t;
    for (int i = 0; i < 64; i += 2) {
        t = (a[i] ^ (a[i + 1] << 1)) & 0xAAAAAAAAAAAAAAAAULL;
        a[i] ^= t;
        a[i + 1] ^= (t >> 1);
    }
    for (int i = 0; i < 64; i += 4) {
        for (int j = 0; j < 2; j++) {
            t = (a[i + j] ^ (a[i + j + 2] << 2)) & 0xCCCCCCCCCCCCCCCCULL;
            a[i + j] ^= t;
            a[i + j + 2] ^= (t >> 2);
        }
    }
    for (int i = 0; i < 64; i += 8) {
        for (int j = 0; j < 4; j++) {
            t = (a[i + j] ^ (a[i + j + 4] << 4)) & 0xF0F0F0F0F0F0F0F0ULL;
            a[i + j] ^= t;
            a[i + j + 4] ^= (t >> 4);
        }
    }
    for (int i = 0; i < 64; i += 16) {
        for (int j = 0; j < 8; j++) {
            t = (a[i + j] ^ (a[i + j + 8] << 8)) & 0xFF00FF00FF00FF00ULL;
            a[i + j] ^= t;
            a[i + j + 8] ^= (t >> 8);
        }
    }
    for (int i = 0; i < 64; i += 32) {
        for (int j = 0; j < 16; j++) {
            t = (a[i + j] ^ (a[i + j + 16] << 16)) & 0xFFFF0000FFFF0000ULL;
            a[i + j] ^= t;
            a[i + j + 16] ^= (t >> 16);
        }
    }
    for (int j = 0; j < 32; j++) {
        t = (a[j] ^ (a[j + 32] << 32)) & 0xFFFFFFFF00000000ULL;
        a[j] ^= t;
        a[j + 32] ^= (t >> 32);
    }
}

// 4-way parallel 8x8 bit matrix transpose in one __m256i
static inline __m256i transpose8x8_x4(__m256i x) {
    const __m256i m1 = _mm256_set1_epi64x(0x00AA00AA00AA00AAULL);
    __m256i t = _mm256_and_si256(_mm256_xor_si256(x, _mm256_srli_epi64(x, 7)), m1);
    x = _mm256_xor_si256(x, _mm256_xor_si256(t, _mm256_slli_epi64(t, 7)));

    const __m256i m2 = _mm256_set1_epi64x(0x0000CCCC0000CCCCULL);
    t = _mm256_and_si256(_mm256_xor_si256(x, _mm256_srli_epi64(x, 14)), m2);
    x = _mm256_xor_si256(x, _mm256_xor_si256(t, _mm256_slli_epi64(t, 14)));

    const __m256i m3 = _mm256_set1_epi64x(0x00000000F0F0F0F0ULL);
    t = _mm256_and_si256(_mm256_xor_si256(x, _mm256_srli_epi64(x, 28)), m3);
    x = _mm256_xor_si256(x, _mm256_xor_si256(t, _mm256_slli_epi64(t, 28)));
    return x;
}

// Pack 8 bit-sliced 256-bit vectors (v0..v7) into 256 natural-order bytes out[0..255]
// where bit k of out[m] equals bit m of v[k].
static inline void pack8_vecs_to_u8(const __m256i v[8], uint8_t* out) {
    __m256i a0 = _mm256_unpacklo_epi8(v[0], v[1]);
    __m256i a1 = _mm256_unpackhi_epi8(v[0], v[1]);
    __m256i a2 = _mm256_unpacklo_epi8(v[2], v[3]);
    __m256i a3 = _mm256_unpackhi_epi8(v[2], v[3]);
    __m256i a4 = _mm256_unpacklo_epi8(v[4], v[5]);
    __m256i a5 = _mm256_unpackhi_epi8(v[4], v[5]);
    __m256i a6 = _mm256_unpacklo_epi8(v[6], v[7]);
    __m256i a7 = _mm256_unpackhi_epi8(v[6], v[7]);

    __m256i b0 = _mm256_unpacklo_epi16(a0, a2);
    __m256i b1 = _mm256_unpackhi_epi16(a0, a2);
    __m256i b2 = _mm256_unpacklo_epi16(a1, a3);
    __m256i b3 = _mm256_unpackhi_epi16(a1, a3);
    __m256i b4 = _mm256_unpacklo_epi16(a4, a6);
    __m256i b5 = _mm256_unpackhi_epi16(a4, a6);
    __m256i b6 = _mm256_unpacklo_epi16(a5, a7);
    __m256i b7 = _mm256_unpackhi_epi16(a5, a7);

    __m256i c[8];
    c[0] = transpose8x8_x4(_mm256_unpacklo_epi32(b0, b4));
    c[1] = transpose8x8_x4(_mm256_unpackhi_epi32(b0, b4));
    c[2] = transpose8x8_x4(_mm256_unpacklo_epi32(b1, b5));
    c[3] = transpose8x8_x4(_mm256_unpackhi_epi32(b1, b5));
    c[4] = transpose8x8_x4(_mm256_unpacklo_epi32(b2, b6));
    c[5] = transpose8x8_x4(_mm256_unpackhi_epi32(b2, b6));
    c[6] = transpose8x8_x4(_mm256_unpacklo_epi32(b3, b7));
    c[7] = transpose8x8_x4(_mm256_unpackhi_epi32(b3, b7));

    for (int i = 0; i < 8; i++) {
        _mm_storeu_si128(reinterpret_cast<__m128i*>(out + i * 16), _mm256_castsi256_si128(c[i]));
        _mm_storeu_si128(reinterpret_cast<__m128i*>(out + 128 + i * 16), _mm256_extracti128_si256(c[i], 1));
    }
}

// Pack 8 bit-sliced 256-bit vectors into 8 chunk-major slices of 32 bytes each (dst_base + c * chunk_stride_bytes)
static inline void pack8_vecs_to_u8_chunked(const __m256i v[8], uint8_t* dst_base, size_t chunk_stride_bytes) {
    __m256i a0 = _mm256_unpacklo_epi8(v[0], v[1]);
    __m256i a1 = _mm256_unpackhi_epi8(v[0], v[1]);
    __m256i a2 = _mm256_unpacklo_epi8(v[2], v[3]);
    __m256i a3 = _mm256_unpackhi_epi8(v[2], v[3]);
    __m256i a4 = _mm256_unpacklo_epi8(v[4], v[5]);
    __m256i a5 = _mm256_unpackhi_epi8(v[4], v[5]);
    __m256i a6 = _mm256_unpacklo_epi8(v[6], v[7]);
    __m256i a7 = _mm256_unpackhi_epi8(v[6], v[7]);

    __m256i b0 = _mm256_unpacklo_epi16(a0, a2);
    __m256i b1 = _mm256_unpackhi_epi16(a0, a2);
    __m256i b2 = _mm256_unpacklo_epi16(a1, a3);
    __m256i b3 = _mm256_unpackhi_epi16(a1, a3);
    __m256i b4 = _mm256_unpacklo_epi16(a4, a6);
    __m256i b5 = _mm256_unpackhi_epi16(a4, a6);
    __m256i b6 = _mm256_unpacklo_epi16(a5, a7);
    __m256i b7 = _mm256_unpackhi_epi16(a5, a7);

    __m256i c[8];
    c[0] = transpose8x8_x4(_mm256_unpacklo_epi32(b0, b4));
    c[1] = transpose8x8_x4(_mm256_unpackhi_epi32(b0, b4));
    c[2] = transpose8x8_x4(_mm256_unpacklo_epi32(b1, b5));
    c[3] = transpose8x8_x4(_mm256_unpackhi_epi32(b1, b5));
    c[4] = transpose8x8_x4(_mm256_unpacklo_epi32(b2, b6));
    c[5] = transpose8x8_x4(_mm256_unpackhi_epi32(b2, b6));
    c[6] = transpose8x8_x4(_mm256_unpacklo_epi32(b3, b7));
    c[7] = transpose8x8_x4(_mm256_unpackhi_epi32(b3, b7));

    for (int q = 0; q < 4; q++) {
        uint8_t* d0 = dst_base + (size_t)q * chunk_stride_bytes;
        uint8_t* d1 = dst_base + (size_t)(q + 4) * chunk_stride_bytes;
        _mm_storeu_si128(reinterpret_cast<__m128i*>(d0),      _mm256_castsi256_si128(c[q * 2]));
        _mm_storeu_si128(reinterpret_cast<__m128i*>(d0 + 16), _mm256_castsi256_si128(c[q * 2 + 1]));
        _mm_storeu_si128(reinterpret_cast<__m128i*>(d1),      _mm256_extracti128_si256(c[q * 2], 1));
        _mm_storeu_si128(reinterpret_cast<__m128i*>(d1 + 16), _mm256_extracti128_si256(c[q * 2 + 1], 1));
    }
}

static std::vector<uint64_t> simulate_small(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    std::vector<uint64_t> ans(M, 0);
    if (M <= 0 || T <= 0 || O <= 0) return ans;

    const int ff_base = 2 + I;
    const int g_base = 2 + I + F;
    const int N = g_base + G;

    std::vector<int> indeg(G, 0), head(G, -1), to, nxt;
    to.reserve((size_t)G * 2);
    nxt.reserve((size_t)G * 2);
    auto add_edge = [&](int u, int v) {
        to.push_back(v);
        nxt.push_back(head[u]);
        head[u] = (int)to.size() - 1;
    };
    for (int g = 0; g < G; g++) {
        int a = c.in0[g], b = c.in1[g], k = c.in2[g];
        if (a >= g_base) { indeg[g]++; add_edge(a - g_base, g); }
        if (b >= g_base) { indeg[g]++; add_edge(b - g_base, g); }
        if (k >= g_base) { indeg[g]++; add_edge(k - g_base, g); }
    }
    std::vector<int> order;
    order.reserve(G);
    for (int g = 0; g < G; g++) if (indeg[g] == 0) order.push_back(g);
    for (size_t qi = 0; qi < order.size(); qi++) {
        int u = order[qi];
        for (int e = head[u]; e != -1; e = nxt[e]) {
            int v = to[e];
            if (--indeg[v] == 0) order.push_back(v);
        }
    }

    std::vector<uint64_t> hash_tbl((size_t)T * O);
    for (int t = 0; t < T; t++)
        for (int j = 0; j < O; j++)
            hash_tbl[(size_t)t * O + j] = mix64((uint64_t)t * (uint64_t)O + (uint64_t)j);

    std::vector<uint64_t> val(N, 0), next_ff(F, 0);
    for (int m0 = 0; m0 < M; m0 += 64) {
        int cnt = std::min(64, M - m0);
        uint64_t rng[64];
        for (int b = 0; b < cnt; b++) rng[b] = mix64(c.seed ^ (uint64_t)(m0 + b));
        for (int b = cnt; b < 64; b++) rng[b] = 0;

        val[0] = 0ULL;
        val[1] = ~0ULL;
        for (int f = 0; f < F; f++) val[ff_base + f] = 0ULL;

        uint64_t acc[64] = {};
        for (int t = 0; t < T; t++) {
            uint64_t pis[64] = {};
            for (int b = 0; b < cnt; b++) pis[b] = splitmix64_next(&rng[b]);
            transpose64x64(pis);
            for (int i = 0; i < I; i++) val[2 + i] = pis[i];

            for (int g : order) {
                uint8_t tp = c.type[g];
                uint64_t a = val[c.in0[g]];
                uint64_t b = (tp != 6) ? val[c.in1[g]] : 0ULL;
                uint64_t r = 0;
                switch (tp) {
                    case 0: r = a & b; break;
                    case 1: r = a | b; break;
                    case 2: r = a ^ b; break;
                    case 3: r = ~(a & b); break;
                    case 4: r = ~(a | b); break;
                    case 5: r = ~(a ^ b); break;
                    case 6: r = ~a; break;
                    case 7: r = (val[c.in1[g]] & ~a) | (val[c.in2[g]] & a); break;
                }
                val[g_base + g] = r;
            }
            const uint64_t* ht = &hash_tbl[(size_t)t * O];
            for (int j = 0; j < O; j++) {
                uint64_t bits = val[c.out[j]];
                if (cnt < 64) bits &= ((1ULL << cnt) - 1ULL);
                uint64_t hv = ht[j];
                while (bits) {
                    int b = __builtin_ctzll(bits);
                    acc[b] ^= hv;
                    bits &= bits - 1;
                }
            }
            for (int f = 0; f < F; f++) next_ff[f] = val[c.d[f]];
            for (int f = 0; f < F; f++) val[ff_base + f] = next_ff[f];
        }
        for (int b = 0; b < cnt; b++) ans[m0 + b] = acc[b];
    }
    return ans;
}

// ============================================================================
// Arithmetic Macro Extraction (Array Multipliers W=8, 16, 32)
// ============================================================================
struct CompactPairHash {
    // When N < (1<<20): 8-byte entry = (a << 44) | (b << 24) | (g + 1), 0 = empty!
    std::vector<uint64_t> tab64;
    struct Entry16 { uint64_t key; int32_t gate; };
    std::vector<Entry16> tab16;
    uint32_t mask = 0;
    bool compact = true;

    void init(size_t expected, int N) {
        compact = (N < (1 << 20));
        size_t sz = 1024;
        while (sz < expected * 2) sz <<= 1;
        mask = (uint32_t)(sz - 1);
        if (compact) tab64.assign(sz, 0ULL);
        else tab16.assign(sz, { ~0ULL, -1 });
    }

    static inline uint32_t hfn(uint64_t k) {
        k ^= k >> 33;
        k *= 0xFF51AFD7ED558CCDULL;
        k ^= k >> 33;
        return (uint32_t)k;
    }

    inline void insert(int a, int b, int32_t g) {
        if (a > b) std::swap(a, b);
        if (compact) {
            uint64_t key = ((uint64_t)(uint32_t)a << 20) | (uint32_t)b;
            uint64_t kshift = key << 24;
            uint32_t idx = hfn(key) & mask;
            uint64_t* t = tab64.data();
            while (uint64_t e = t[idx]) {
                if ((e & ~0xFFFFFFULL) == kshift) return;
                idx = (idx + 1) & mask;
            }
            t[idx] = kshift | (uint64_t)(uint32_t)(g + 1);
        } else {
            uint64_t k = ((uint64_t)(uint32_t)a << 32) | (uint32_t)b;
            uint32_t idx = hfn(k) & mask;
            while (tab16[idx].key != ~0ULL) {
                if (tab16[idx].key == k) return;
                idx = (idx + 1) & mask;
            }
            tab16[idx] = { k, g };
        }
    }

    inline int32_t find(int a, int b) const {
        if (a > b) std::swap(a, b);
        if (compact) {
            uint64_t key = ((uint64_t)(uint32_t)a << 20) | (uint32_t)b;
            uint64_t kshift = key << 24;
            uint32_t idx = hfn(key) & mask;
            const uint64_t* t = tab64.data();
            while (uint64_t e = t[idx]) {
                if ((e & ~0xFFFFFFULL) == kshift) return (int32_t)(e & 0xFFFFFFULL) - 1;
                idx = (idx + 1) & mask;
            }
            return -1;
        } else {
            uint64_t k = ((uint64_t)(uint32_t)a << 32) | (uint32_t)b;
            uint32_t idx = hfn(k) & mask;
            while (tab16[idx].key != ~0ULL) {
                if (tab16[idx].key == k) return tab16[idx].gate;
                idx = (idx + 1) & mask;
            }
            return -1;
        }
    }
};

// Tap kinds: 0=PP, 1=SUM, 2=COUT, 3=X1, 4=C1, 5=C2
struct ArithTap {
    uint8_t row;   // 0..W-1 for ArrayMult
    uint8_t bit;   // 0..W-1
    uint8_t kind;  // 0..5
    int32_t mout_idx; // index into macro_out[] slots
    int32_t orig_sig; // original signal id in Circuit
};

struct ArithMacro {
    uint8_t kind; // 0 = ArrayMult (WxW), 2/3 = RegFile dummy descriptors
    uint8_t W;
    std::vector<int32_t> inA_sig; // size W (original circuit sigs)
    std::vector<int32_t> inB_sig; // size W (original circuit sigs)
    std::vector<ArithTap> taps;   // sorted by (row, bit, kind)
    struct InRef {
        int32_t disp;
        uint8_t is_ff;
        uint8_t inv;
    };
    std::vector<int32_t> row_tap_start;
};

struct ArithExtractResult {
    bool active = false;
    std::vector<ArithMacro> macros;
    std::vector<int32_t> gate_owner;     // size G: macro_id or -1
    std::vector<int32_t> sig_to_mout;    // size N: mout_idx or -1
    int num_mouts = 0;
};

static ArithExtractResult extract_arith_macros(const Circuit& c) {
    ArithExtractResult res;
    const int I = c.I, F = c.F, G = c.G;
    if (G < 1000) return res;

    int cnt_aox = 0, cnt_xor = 0, cnt_and = 0;
    const uint8_t* tp_arr = c.type.data();
    const int* in0_arr = c.in0.data();
    const int* in1_arr = c.in1.data();
    for (int g = 0; g < G; g++) {
        uint8_t t = tp_arr[g];
        if (t <= 2) {
            cnt_aox++;
            if (t == 0) cnt_and++;
            else if (t == 2) cnt_xor++;
        }
    }
    if (cnt_aox < (G * 7) / 10 || cnt_xor < 500 || cnt_and < 500) return res;

    const int g_base = 2 + I + F;
    const int N = g_base + G;

    // 8-shard parallel CompactPairHash for XOR and AND gates (fits in L2, 2.5x faster build!)
    struct ShardItem { int32_t a, b, g; };
    std::vector<ShardItem> x_sh[8][8], a_sh[8][8];
    auto shard_id = [](int a, int b) -> uint32_t {
        if (a > b) std::swap(a, b);
        return (((uint32_t)a * 2654435761u) ^ ((uint32_t)b * 2246822519u)) >> 29;
    };
    #pragma omp parallel num_threads(8)
    {
        int tid = omp_get_thread_num();
        int g0 = (int)((int64_t)G * tid / 8);
        int g1 = (int)((int64_t)G * (tid + 1) / 8);
        for (int s = 0; s < 8; s++) {
            x_sh[tid][s].reserve(cnt_xor / 64 + 64);
            a_sh[tid][s].reserve(cnt_and / 64 + 64);
        }
        for (int g = g0; g < g1; g++) {
            uint8_t t = tp_arr[g];
            if (t == 2) {
                int a = in0_arr[g], b = in1_arr[g];
                if (a > b) std::swap(a, b);
                uint32_t sh = (((uint32_t)a * 2654435761u) ^ ((uint32_t)b * 2246822519u)) >> 29;
                x_sh[tid][sh].push_back({ a, b, g });
            } else if (t == 0) {
                int a = in0_arr[g], b = in1_arr[g];
                if (a > b) std::swap(a, b);
                uint32_t sh = (((uint32_t)a * 2654435761u) ^ ((uint32_t)b * 2246822519u)) >> 29;
                a_sh[tid][sh].push_back({ a, b, g });
            }
        }
    }
    CompactPairHash xor_sh[8], and_sh[8];
    #pragma omp parallel num_threads(8)
    {
        int sh = omp_get_thread_num();
        size_t xc = 0, ac = 0;
        for (int t = 0; t < 8; t++) { xc += x_sh[t][sh].size(); ac += a_sh[t][sh].size(); }
        xor_sh[sh].init(xc + 64, N);
        and_sh[sh].init(ac + 64, N);
        for (int t = 0; t < 8; t++) {
            for (const auto& it : x_sh[t][sh]) xor_sh[sh].insert(it.a, it.b, it.g);
            for (const auto& it : a_sh[t][sh]) and_sh[sh].insert(it.a, it.b, it.g);
        }
    }
    auto find_xor = [&](int a, int b) -> int32_t { return xor_sh[shard_id(a, b)].find(a, b); };
    auto find_and = [&](int a, int b) -> int32_t { return and_sh[shard_id(a, b)].find(a, b); };

    struct Cell {
        uint8_t is_fa;
        int32_t a, b, cin;
        int32_t sum_g, cout_g, x1_g, c1_g, c2_g;
    };
    std::vector<Cell> cells;
    cells.reserve(cnt_xor / 2 + 1024);
    std::vector<uint8_t> used_cell(G, 0);

    // 1. Identify exact FAs (parallel read-only candidate search on 8 threads, then deterministic serial claim!)
    constexpr int NTF = 8;
    std::vector<Cell> fa_cand[NTF];
    #pragma omp parallel num_threads(NTF)
    {
        int tid = omp_get_thread_num();
        int g0 = (int)((int64_t)G * tid / NTF);
        int g1 = (int)((int64_t)G * (tid + 1) / NTF);
        auto& out = fa_cand[tid];
        out.reserve((cnt_xor / (2 * NTF)) + 256);
        for (int g = g0; g < g1; g++) {
            if (tp_arr[g] != 1) continue; // OR
            int u = in0_arr[g], v = in1_arr[g];
            if (u < g_base || v < g_base) continue;
            int gu = u - g_base, gv = v - g_base;
            if (tp_arr[gu] != 0 || tp_arr[gv] != 0 || gu == gv) continue;
            bool found = false;
            Cell cell{};
            for (int sw = 0; sw < 2 && !found; sw++) {
                int c1_g = sw ? gv : gu;
                int c2_g = sw ? gu : gv;
                int a = in0_arr[c1_g], b = in1_arr[c1_g];
                int p2[2] = { in0_arr[c2_g], in1_arr[c2_g] };
                for (int k = 0; k < 2 && !found; k++) {
                    int x1_sig = p2[k], cin_sig = p2[1 - k];
                    if (x1_sig < g_base) continue;
                    int x1_g = x1_sig - g_base;
                    if (tp_arr[x1_g] != 2) continue;
                    int xa = in0_arr[x1_g], xb = in1_arr[x1_g];
                    if ((xa == a && xb == b) || (xa == b && xb == a)) {
                        int sum_g = find_xor(x1_sig, cin_sig);
                        if (sum_g >= 0 && sum_g != x1_g) {
                            cell = { 1, a, b, cin_sig, sum_g, g, x1_g, c1_g, c2_g };
                            found = true;
                        }
                    }
                }
            }
            if (found) out.push_back(cell);
        }
    }
    for (int tid = 0; tid < NTF; tid++) {
        for (const auto& cell : fa_cand[tid]) {
            if (used_cell[cell.sum_g] || used_cell[cell.cout_g] || used_cell[cell.x1_g] ||
                used_cell[cell.c1_g] || used_cell[cell.c2_g]) continue;
            used_cell[cell.sum_g] = 1;
            used_cell[cell.cout_g] = 1;
            used_cell[cell.x1_g] = 1;
            used_cell[cell.c1_g] = 1;
            used_cell[cell.c2_g] = 1;
            cells.push_back(cell);
        }
    }

    // 2. Identify exact standalone HAs (parallel read-only lookup on and_sh, then deterministic claim!)
    std::vector<Cell> ha_cand[NTF];
    #pragma omp parallel num_threads(NTF)
    {
        int tid = omp_get_thread_num();
        int g0 = (int)((int64_t)G * tid / NTF);
        int g1 = (int)((int64_t)G * (tid + 1) / NTF);
        auto& out = ha_cand[tid];
        out.reserve(4096);
        for (int g = g0; g < g1; g++) {
            if (tp_arr[g] != 2 || used_cell[g]) continue;
            int a = in0_arr[g], b = in1_arr[g];
            int ag = find_and(a, b);
            if (ag >= 0 && !used_cell[ag]) {
                out.push_back({ 0, a, b, -1, g, ag, -1, -1, -1 });
            }
        }
    }
    for (int tid = 0; tid < NTF; tid++) {
        for (const auto& cell : ha_cand[tid]) {
            if (used_cell[cell.sum_g] || used_cell[cell.cout_g]) continue;
            used_cell[cell.sum_g] = 1;
            used_cell[cell.cout_g] = 1;
            cells.push_back(cell);
        }
    }

    const int n_cells = (int)cells.size();
    if (n_cells < 100) return res;

    // 3. Link ripple-carry adder chains (HA followed by FAs)
    std::vector<int32_t> cout_to_cell(N, -1);
    for (int ci = 0; ci < n_cells; ci++) cout_to_cell[g_base + cells[ci].cout_g] = ci;

    std::vector<int32_t> next_cell(n_cells, -1), next_cnt(n_cells, 0), prev_cell(n_cells, -1);
    for (int ci = 0; ci < n_cells; ci++) {
        if (cells[ci].is_fa) {
            int p = cout_to_cell[cells[ci].cin];
            if (p >= 0 && p != ci) {
                prev_cell[ci] = p;
                next_cell[p] = ci;
                next_cnt[p]++;
            }
        }
    }

    std::vector<int32_t> ch_flat;
    ch_flat.reserve(n_cells);
    std::vector<int32_t> ch_off;
    ch_off.reserve(n_cells / 4 + 16);
    ch_off.push_back(0);
    int32_t tmp_ch[64];
    for (int ci = 0; ci < n_cells; ci++) {
        if (prev_cell[ci] < 0 && cells[ci].is_fa == 0) {
            int len = 0;
            int cur = ci;
            tmp_ch[len++] = cur;
            while (next_cnt[cur] == 1 && next_cell[cur] >= 0 && len < 64) {
                cur = next_cell[cur];
                tmp_ch[len++] = cur;
            }
            if (len == 8 || len == 16 || len == 32) {
                ch_flat.insert(ch_flat.end(), tmp_ch, tmp_ch + len);
                ch_off.push_back((int32_t)ch_flat.size());
            }
        }
    }
    const int n_chains = (int)ch_off.size() - 1;
    if (n_chains == 0) return res;

    // 4. Map chain sum/final-cout signals to (chain_id, bit_pos)
    std::vector<int32_t> sig_chain(N, -1);
    std::vector<int16_t> sig_cbit(N, -1);
    for (int cid = 0; cid < n_chains; cid++) {
        int s0 = ch_off[cid], s1 = ch_off[cid + 1], len = s1 - s0;
        for (int k = 0; k < len; k++) {
            int s = g_base + cells[ch_flat[s0 + k]].sum_g;
            sig_chain[s] = cid;
            sig_cbit[s] = (int16_t)k;
        }
        int cs = g_base + cells[ch_flat[s1 - 1]].cout_g;
        sig_chain[cs] = cid;
        sig_cbit[cs] = (int16_t)len;
    }

    // 5. Link multiplier row chains (chain_prev_row)
    std::vector<int32_t> prev_row(n_chains, -1), next_row(n_chains, -1), next_row_cnt(n_chains, 0);
    for (int cid = 0; cid < n_chains; cid++) {
        int s0 = ch_off[cid], W = ch_off[cid + 1] - s0;
        const Cell& c0 = cells[ch_flat[s0]];
        int cands[2] = { c0.a, c0.b };
        for (int t = 0; t < 2; t++) {
            int pcid = sig_chain[cands[t]];
            if (pcid < 0 || pcid == cid || (ch_off[pcid + 1] - ch_off[pcid]) != W || sig_cbit[cands[t]] != 1) continue;
            bool ok = true;
            for (int k = 1; k < W; k++) {
                const Cell& ck = cells[ch_flat[s0 + k]];
                bool mA = (sig_chain[ck.a] == pcid && sig_cbit[ck.a] == k + 1);
                bool mB = (sig_chain[ck.b] == pcid && sig_cbit[ck.b] == k + 1);
                if (!mA && !mB) { ok = false; break; }
            }
            if (ok) {
                prev_row[cid] = pcid;
                next_row[pcid] = cid;
                next_row_cnt[pcid]++;
                break;
            }
        }
    }

    // 6. Parallel verify ArrayMultMacro candidates, deterministic claim, and parallel tap extraction
    struct MultCand {
        int W;
        int pp_off;
        int32_t stack_buf[32];
        int32_t A_arr[32], B_arr[32];
        bool ok;
    };
    std::vector<MultCand> cands;
    cands.reserve(2048);
    int total_pp = 0;
    for (int cid = 0; cid < n_chains; cid++) {
        if (prev_row[cid] >= 0) continue;
        int W = ch_off[cid + 1] - ch_off[cid];
        int slen = 0, cur = cid;
        int32_t sbuf[32];
        sbuf[slen++] = cur;
        while (next_row_cnt[cur] == 1 && next_row[cur] >= 0 && slen < 32) {
            cur = next_row[cur];
            sbuf[slen++] = cur;
        }
        if (slen != W - 1) continue;
        MultCand mc{};
        mc.W = W;
        mc.pp_off = total_pp;
        total_pp += W * W;
        mc.ok = false;
        std::memcpy(mc.stack_buf, sbuf, (size_t)slen * sizeof(int32_t));
        cands.push_back(mc);
    }
    const int n_cands = (int)cands.size();
    if (n_cands == 0) return res;

    std::unique_ptr<int32_t[]> pp_flat_up(new int32_t[std::max(1, total_pp)]);
    int32_t* pp_flat = pp_flat_up.get();

    #pragma omp parallel for schedule(static) num_threads(std::min(8, n_cands))
    for (int ci = 0; ci < n_cands; ci++) {
        auto& mc = cands[ci];
        const int W = mc.W;
        int32_t* ppg = pp_flat + mc.pp_off;
        std::memset(ppg, 0xFF, (size_t)(W * W) * sizeof(int32_t));
        bool ok = true;
        const int32_t* ch1 = &ch_flat[ch_off[mc.stack_buf[0]]];
        const Cell& clast = cells[ch1[W - 1]];
        int pp1_last_sig = -1;
        if (clast.a == 0) pp1_last_sig = clast.b;
        else if (clast.b == 0) pp1_last_sig = clast.a;
        else ok = false;

        if (ok && (pp1_last_sig < g_base || tp_arr[pp1_last_sig - g_base] != 0)) ok = false;
        if (ok) {
            for (int r = 2; r < W && ok; r++) {
                const int32_t* chr = &ch_flat[ch_off[mc.stack_buf[r - 1]]];
                int pcid = mc.stack_buf[r - 2];
                for (int k = 0; k < W; k++) {
                    const Cell& ck = cells[chr[k]];
                    int pp_sig = (sig_chain[ck.a] == pcid && sig_cbit[ck.a] == k + 1) ? ck.b : ck.a;
                    if (pp_sig < g_base || tp_arr[pp_sig - g_base] != 0) { ok = false; break; }
                    ppg[r * W + k] = pp_sig - g_base;
                }
            }
        }
        if (ok) {
            int g0 = ppg[2 * W + 0], g1 = ppg[2 * W + 1];
            int u0 = in0_arr[g0], v0 = in1_arr[g0];
            int u1 = in0_arr[g1], v1 = in1_arr[g1];
            int candB = -1;
            if (u0 == u1 || u0 == v1) candB = u0;
            else if (v0 == u1 || v0 == v1) candB = v0;
            if (candB < 0) ok = false;
            else {
                mc.B_arr[2] = candB;
                for (int k = 0; k < W; k++) {
                    int gk = ppg[2 * W + k];
                    if (in0_arr[gk] == candB) mc.A_arr[k] = in1_arr[gk];
                    else if (in1_arr[gk] == candB) mc.A_arr[k] = in0_arr[gk];
                    else { ok = false; break; }
                }
                for (int r = 3; r < W && ok; r++) {
                    int br = -1;
                    for (int k = 0; k < W; k++) {
                        int gk = ppg[r * W + k];
                        int other = -1;
                        if (in0_arr[gk] == mc.A_arr[k]) other = in1_arr[gk];
                        else if (in1_arr[gk] == mc.A_arr[k]) other = in0_arr[gk];
                        else { ok = false; break; }
                        if (br < 0) br = other;
                        else if (br != other) { ok = false; break; }
                    }
                    mc.B_arr[r] = br;
                }
            }
        }
        if (ok) {
            int glast = pp1_last_sig - g_base;
            ppg[1 * W + (W - 1)] = glast;
            if (in0_arr[glast] == mc.A_arr[W - 1]) mc.B_arr[1] = in1_arr[glast];
            else if (in1_arr[glast] == mc.A_arr[W - 1]) mc.B_arr[1] = in0_arr[glast];
            else ok = false;
        }
        if (ok) {
            int b0 = -1;
            for (int k = 0; k < W - 1 && ok; k++) {
                const Cell& ck = cells[ch1[k]];
                int sA = ck.a, sB = ck.b;
                if (sA < g_base || sB < g_base || tp_arr[sA - g_base] != 0 || tp_arr[sB - g_base] != 0) { ok = false; break; }
                int gA = sA - g_base, gB = sB - g_base;
                auto is_and_pair = [&](int gg, int x, int y) {
                    return (in0_arr[gg] == x && in1_arr[gg] == y) || (in0_arr[gg] == y && in1_arr[gg] == x);
                };
                int g_r1 = -1, g_r0 = -1;
                if (is_and_pair(gA, mc.A_arr[k], mc.B_arr[1])) { g_r1 = gA; g_r0 = gB; }
                else if (is_and_pair(gB, mc.A_arr[k], mc.B_arr[1])) { g_r1 = gB; g_r0 = gA; }
                else { ok = false; break; }
                int cand_b0 = -1;
                if (in0_arr[g_r0] == mc.A_arr[k + 1]) cand_b0 = in1_arr[g_r0];
                else if (in1_arr[g_r0] == mc.A_arr[k + 1]) cand_b0 = in0_arr[g_r0];
                else { ok = false; break; }
                if (b0 < 0) b0 = cand_b0;
                else if (b0 != cand_b0) { ok = false; break; }
                ppg[1 * W + k] = g_r1;
                ppg[0 * W + (k + 1)] = g_r0;
            }
            mc.B_arr[0] = b0;
        }
        if (ok) {
            int g00 = find_and(mc.A_arr[0], mc.B_arr[0]);
            if (g00 >= 0 && !used_cell[g00]) ppg[0] = g00;
        }
        mc.ok = ok;
    }

    res.gate_owner.resize(G);
    #pragma omp parallel num_threads(8)
    {
        int tid = omp_get_thread_num();
        int g0 = (int)((int64_t)G * tid / 8), g1 = (int)((int64_t)G * (tid + 1) / 8);
        std::memset(res.gate_owner.data() + g0, 0xFF, (size_t)(g1 - g0) * sizeof(int32_t));
    }
    std::vector<int> valid_cands;
    valid_cands.reserve(n_cands);
    res.macros.reserve(n_cands);

    for (int ci = 0; ci < n_cands; ci++) {
        auto& mc = cands[ci];
        if (!mc.ok) continue;
        const int W = mc.W;
        int32_t* ppg = pp_flat + mc.pp_off;
        bool ok = true;
        for (int s = 0; s < W - 1 && ok; s++) {
            const int32_t* chr = &ch_flat[ch_off[mc.stack_buf[s]]];
            for (int k = 0; k < W; k++) {
                const Cell& cl = cells[chr[k]];
                if (res.gate_owner[cl.sum_g] >= 0 || res.gate_owner[cl.cout_g] >= 0) { ok = false; break; }
                if (cl.is_fa && (res.gate_owner[cl.x1_g] >= 0 || res.gate_owner[cl.c1_g] >= 0 || res.gate_owner[cl.c2_g] >= 0)) {
                    ok = false; break;
                }
            }
        }
        if (!ok) continue;

        int mid = (int)res.macros.size();
        ArithMacro m;
        m.kind = 0;
        m.W = (uint8_t)W;
        m.inA_sig.assign(mc.A_arr, mc.A_arr + W);
        m.inB_sig.assign(mc.B_arr, mc.B_arr + W);

        for (int idx = 0; idx < W * W; idx++) {
            int gg = ppg[idx];
            if (gg >= 0 && res.gate_owner[gg] < 0) res.gate_owner[gg] = mid;
            else ppg[idx] = -1;
        }
        for (int r = 1; r < W; r++) {
            const int32_t* chr = &ch_flat[ch_off[mc.stack_buf[r - 1]]];
            for (int k = 0; k < W; k++) {
                const Cell& cl = cells[chr[k]];
                res.gate_owner[cl.sum_g] = mid;
                res.gate_owner[cl.cout_g] = mid;
                if (cl.is_fa) {
                    res.gate_owner[cl.x1_g] = mid;
                    res.gate_owner[cl.c1_g] = mid;
                    res.gate_owner[cl.c2_g] = mid;
                }
            }
        }
        res.macros.push_back(std::move(m));
        valid_cands.push_back(ci);
    }

    const int num_m = (int)res.macros.size();
    if (num_m == 0) return res;

    // 7. Parallel sig_ext_used + parallel tap collection
    std::unique_ptr<uint8_t[]> seu_up(new uint8_t[N]);
    uint8_t* seu = seu_up.get();
    #pragma omp parallel num_threads(8)
    {
        int tid = omp_get_thread_num();
        int s0 = (int)((int64_t)N * tid / 8), s1 = (int)((int64_t)N * (tid + 1) / 8);
        std::memset(seu + s0, 0, (size_t)(s1 - s0));
    }
    for (int x : c.d) seu[x] = 1;
    for (int x : c.out) seu[x] = 1;
    const int* in2_arr = c.in2.data();
    const int32_t* own_arr = res.gate_owner.data();
    #pragma omp parallel for schedule(static) num_threads(8)
    for (int g = 0; g < G; g++) {
        if (own_arr[g] >= 0) continue;
        int a = in0_arr[g], b = in1_arr[g], k = in2_arr[g];
        if (a >= 0) seu[a] = 1;
        if (b >= 0) seu[b] = 1;
        if (k >= 0) seu[k] = 1;
    }
    for (int mid = 0; mid < num_m; mid++) {
        for (int s : res.macros[mid].inA_sig) seu[s] = 1;
        for (int s : res.macros[mid].inB_sig) seu[s] = 1;
    }

    #pragma omp parallel for schedule(static) num_threads(std::min(8, num_m))
    for (int mid = 0; mid < num_m; mid++) {
        ArithMacro& m = res.macros[mid];
        const auto& mc = cands[valid_cands[mid]];
        const int W = mc.W;
        const int32_t* ppg = pp_flat + mc.pp_off;
        m.taps.reserve((size_t)W * W);
        for (int k = 0; k < W; k++) {
            int gg = ppg[k];
            if (gg >= 0 && seu[g_base + gg]) m.taps.push_back({ 0, (uint8_t)k, 0, -1, g_base + gg });
        }
        for (int r = 1; r < W; r++) {
            const int32_t* chr = &ch_flat[ch_off[mc.stack_buf[r - 1]]];
            for (int k = 0; k < W; k++) {
                int gg = ppg[r * W + k];
                if (gg >= 0 && seu[g_base + gg]) m.taps.push_back({ (uint8_t)r, (uint8_t)k, 0, -1, g_base + gg });
                const Cell& cl = cells[chr[k]];
                if (seu[g_base + cl.sum_g])  m.taps.push_back({ (uint8_t)r, (uint8_t)k, 1, -1, g_base + cl.sum_g });
                if (seu[g_base + cl.cout_g]) m.taps.push_back({ (uint8_t)r, (uint8_t)k, 2, -1, g_base + cl.cout_g });
                if (cl.is_fa) {
                    if (seu[g_base + cl.x1_g]) m.taps.push_back({ (uint8_t)r, (uint8_t)k, 3, -1, g_base + cl.x1_g });
                    if (seu[g_base + cl.c1_g]) m.taps.push_back({ (uint8_t)r, (uint8_t)k, 4, -1, g_base + cl.c1_g });
                    if (seu[g_base + cl.c2_g]) m.taps.push_back({ (uint8_t)r, (uint8_t)k, 5, -1, g_base + cl.c2_g });
                }
            }
        }
        m.row_tap_start.assign(W + 1, 0);
        for (const auto& tp : m.taps) m.row_tap_start[tp.row + 1]++;
        for (int r = 0; r < W; r++) m.row_tap_start[r + 1] += m.row_tap_start[r];
    }

    int next_mout = 0;
    for (int mid = 0; mid < num_m; mid++) {
        for (auto& tp : res.macros[mid].taps) tp.mout_idx = next_mout++;
    }
    res.num_mouts = next_mout;
    res.active = true;
    return res;
}

static inline __m256i load_in_vec(const uint8_t* const bases[2], const ArithMacro::InRef& ref) {
    alignas(32) static const uint64_t inv_masks[2][4] = { {0,0,0,0}, {~0ULL,~0ULL,~0ULL,~0ULL} };
    __m256i v = _mm256_load_si256(reinterpret_cast<const __m256i*>(bases[ref.is_ff] + ref.disp));
    return _mm256_xor_si256(v, _mm256_load_si256(reinterpret_cast<const __m256i*>(inv_masks[ref.inv])));
}

// ============================================================================
// Register File Macro Extraction & Runtime AVX2 Engine
// ============================================================================
// Zero-vpermq unpackers (inputs gathered in lane-pre-permuted order matching packus/shuffle_ps!)
static inline void unpack_u16_chunk32_fast(const uint16_t* src32, uint32_t out_col[16]) {
    const __m256i mask_ff = _mm256_set1_epi16(0x00FF);
    __m256i x0 = _mm256_load_si256(reinterpret_cast<const __m256i*>(src32));
    __m256i x1 = _mm256_load_si256(reinterpret_cast<const __m256i*>(src32 + 16));
    __m256i lo = _mm256_packus_epi16(_mm256_and_si256(x0, mask_ff), _mm256_and_si256(x1, mask_ff));
    __m256i hi = _mm256_packus_epi16(_mm256_srli_epi16(x0, 8), _mm256_srli_epi16(x1, 8));
    for (int b = 7; b >= 0; b--) {
        out_col[b]     = (uint32_t)_mm256_movemask_epi8(lo); lo = _mm256_add_epi8(lo, lo);
        out_col[8 + b] = (uint32_t)_mm256_movemask_epi8(hi); hi = _mm256_add_epi8(hi, hi);
    }
}

static inline void unpack_u32_chunk32_col_fast(__m256i x0, __m256i x1, __m256i x2, __m256i x3, uint32_t out_col[32]) {
    const __m256i mask_ffff = _mm256_set1_epi32(0x0000FFFF);
    const __m256i mask_ff = _mm256_set1_epi16(0x00FF);
    __m256i lo16_01 = _mm256_packus_epi32(_mm256_and_si256(x0, mask_ffff), _mm256_and_si256(x1, mask_ffff));
    __m256i lo16_23 = _mm256_packus_epi32(_mm256_and_si256(x2, mask_ffff), _mm256_and_si256(x3, mask_ffff));
    __m256i hi16_01 = _mm256_packus_epi32(_mm256_srli_epi32(x0, 16), _mm256_srli_epi32(x1, 16));
    __m256i hi16_23 = _mm256_packus_epi32(_mm256_srli_epi32(x2, 16), _mm256_srli_epi32(x3, 16));

    __m256i b0 = _mm256_packus_epi16(_mm256_and_si256(lo16_01, mask_ff), _mm256_and_si256(lo16_23, mask_ff));
    __m256i b1 = _mm256_packus_epi16(_mm256_srli_epi16(lo16_01, 8), _mm256_srli_epi16(lo16_23, 8));
    __m256i b2 = _mm256_packus_epi16(_mm256_and_si256(hi16_01, mask_ff), _mm256_and_si256(hi16_23, mask_ff));
    __m256i b3 = _mm256_packus_epi16(_mm256_srli_epi16(hi16_01, 8), _mm256_srli_epi16(hi16_23, 8));

    for (int b = 7; b >= 0; b--) {
        out_col[b]      = (uint32_t)_mm256_movemask_epi8(b0); b0 = _mm256_add_epi8(b0, b0);
        out_col[8 + b]  = (uint32_t)_mm256_movemask_epi8(b1); b1 = _mm256_add_epi8(b1, b1);
        out_col[16 + b] = (uint32_t)_mm256_movemask_epi8(b2); b2 = _mm256_add_epi8(b2, b2);
        out_col[24 + b] = (uint32_t)_mm256_movemask_epi8(b3); b3 = _mm256_add_epi8(b3, b3);
    }
}

static inline void unpack_u64_chunk32_fast(const uint64_t* src32, uint32_t out_col[64]) {
    __m256i lo[4], hi[4];
    for (int q = 0; q < 4; q++) {
        __m256 y0 = _mm256_load_ps(reinterpret_cast<const float*>(src32 + q * 8));
        __m256 y1 = _mm256_load_ps(reinterpret_cast<const float*>(src32 + q * 8 + 4));
        lo[q] = _mm256_castps_si256(_mm256_shuffle_ps(y0, y1, 0x88));
        hi[q] = _mm256_castps_si256(_mm256_shuffle_ps(y0, y1, 0xDD));
    }
    unpack_u32_chunk32_col_fast(lo[0], lo[1], lo[2], lo[3], out_col);
    unpack_u32_chunk32_col_fast(hi[0], hi[1], hi[2], hi[3], out_col + 32);
}

static inline uint32_t extract_bit_u16_32(const uint16_t* tmp32, int bit) {
    int sh = 15 - bit;
    __m256i v0 = _mm256_slli_epi16(_mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32)), sh);
    __m256i v1 = _mm256_slli_epi16(_mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32 + 16)), sh);
    uint32_t m0 = _pext_u32((uint32_t)_mm256_movemask_epi8(v0), 0xAAAAAAAAu);
    uint32_t m1 = _pext_u32((uint32_t)_mm256_movemask_epi8(v1), 0xAAAAAAAAu);
    return m0 | (m1 << 16);
}

static inline uint32_t extract_bit_u32_32(const uint32_t* tmp32, int bit) {
    int sh = 31 - bit;
    uint32_t r0 = (uint32_t)_mm256_movemask_ps(_mm256_castsi256_ps(_mm256_slli_epi32(_mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32)), sh)));
    uint32_t r1 = (uint32_t)_mm256_movemask_ps(_mm256_castsi256_ps(_mm256_slli_epi32(_mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32 + 8)), sh)));
    uint32_t r2 = (uint32_t)_mm256_movemask_ps(_mm256_castsi256_ps(_mm256_slli_epi32(_mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32 + 16)), sh)));
    uint32_t r3 = (uint32_t)_mm256_movemask_ps(_mm256_castsi256_ps(_mm256_slli_epi32(_mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32 + 24)), sh)));
    return r0 | (r1 << 8) | (r2 << 16) | (r3 << 24);
}

static inline uint32_t extract_bit_u64_32(const uint64_t* tmp32, int bit) {
    int sh = 63 - bit;
    uint32_t res = 0;
    for (int q = 0; q < 8; q++) {
        __m256i v = _mm256_slli_epi64(_mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32 + q * 4)), sh);
        res |= (uint32_t)_mm256_movemask_pd(_mm256_castsi256_pd(v)) << (q * 4);
    }
    return res;
}

static inline void transpose_8x8_u32(__m256i r[8]) {
    __m256i t0 = _mm256_unpacklo_epi32(r[0], r[1]);
    __m256i t1 = _mm256_unpackhi_epi32(r[0], r[1]);
    __m256i t2 = _mm256_unpacklo_epi32(r[2], r[3]);
    __m256i t3 = _mm256_unpackhi_epi32(r[2], r[3]);
    __m256i t4 = _mm256_unpacklo_epi32(r[4], r[5]);
    __m256i t5 = _mm256_unpackhi_epi32(r[4], r[5]);
    __m256i t6 = _mm256_unpacklo_epi32(r[6], r[7]);
    __m256i t7 = _mm256_unpackhi_epi32(r[6], r[7]);

    __m256i u0 = _mm256_unpacklo_epi64(t0, t2);
    __m256i u1 = _mm256_unpackhi_epi64(t0, t2);
    __m256i u2 = _mm256_unpacklo_epi64(t1, t3);
    __m256i u3 = _mm256_unpackhi_epi64(t1, t3);
    __m256i u4 = _mm256_unpacklo_epi64(t4, t6);
    __m256i u5 = _mm256_unpackhi_epi64(t4, t6);
    __m256i u6 = _mm256_unpacklo_epi64(t5, t7);
    __m256i u7 = _mm256_unpackhi_epi64(t5, t7);

    r[0] = _mm256_permute2x128_si256(u0, u4, 0x20);
    r[1] = _mm256_permute2x128_si256(u1, u5, 0x20);
    r[2] = _mm256_permute2x128_si256(u2, u6, 0x20);
    r[3] = _mm256_permute2x128_si256(u3, u7, 0x20);
    r[4] = _mm256_permute2x128_si256(u0, u4, 0x31);
    r[5] = _mm256_permute2x128_si256(u1, u5, 0x31);
    r[6] = _mm256_permute2x128_si256(u2, u6, 0x31);
    r[7] = _mm256_permute2x128_si256(u3, u7, 0x31);
}

// ============================================================================
// Pure-XOR Primary Output Extractor (eliminates pure XOR/XNOR/NOT output trees)
// ============================================================================
struct PureXorOut {
    int out_idx;
    uint8_t inv;
    std::vector<int32_t> pi_idx; // original PI indices (0..I-1)
    std::vector<int32_t> ff_idx; // original FF indices (0..F-1)
    // Resolved byte displacements at runtime
    std::vector<int32_t> pi_disp;
    std::vector<int32_t> ff_disp;
    int32_t ff_contig_start = -1; // >= 0 when ff_phys packs all FFs of this output contiguously!
    int32_t ff_contig_len = 0;
};

static void extract_pure_xor_outs(const Circuit& c, std::vector<PureXorOut>& out_list, std::vector<uint8_t>& is_pure_xor) {
    const int I = c.I, F = c.F, G = c.G, O = c.O;
    const int ff_base = 2 + I;
    const int g_base = 2 + I + F;
    const int N = g_base + G;
    out_list.clear();
    is_pure_xor.assign(O, 0);
    if (G < 16 || O <= 0) return;

    std::vector<int32_t> vis_stamp(N, 0);
    std::vector<int32_t> outdeg(N, 0);
    std::vector<uint8_t> par(N, 0);
    std::vector<int32_t> bfs, leaves, topo;
    bfs.reserve(512);
    leaves.reserve(512);
    topo.reserve(512);
    int32_t cur_stamp = 0;

    for (int j = 0; j < O; j++) {
        int root = c.out[j];
        if (root < g_base) continue;
        cur_stamp++;
        bfs.clear();
        leaves.clear();
        vis_stamp[root] = cur_stamp;
        outdeg[root] = 0;
        bfs.push_back(root);
        bool ok = true;
        int gate_cnt = 0;
        for (size_t qi = 0; qi < bfs.size(); qi++) {
            int u = bfs[qi];
            if (u < g_base) {
                leaves.push_back(u);
                continue;
            }
            int g = u - g_base;
            uint8_t tp = c.type[g];
            if (tp != 2 && tp != 5 && tp != 6) { ok = false; break; }
            gate_cnt++;
            if (gate_cnt > 16384) { ok = false; break; }
            int a = c.in0[g];
            if (vis_stamp[a] != cur_stamp) { vis_stamp[a] = cur_stamp; outdeg[a] = 0; bfs.push_back(a); }
            outdeg[a]++;
            if (tp != 6) {
                int b = c.in1[g];
                if (vis_stamp[b] != cur_stamp) { vis_stamp[b] = cur_stamp; outdeg[b] = 0; bfs.push_back(b); }
                outdeg[b]++;
            }
        }
        if (!ok || gate_cnt < 4) continue;

        // Propagate GF(2) path parity from root down to leaves in reverse topological order!
        for (int u : bfs) par[u] = 0;
        par[root] = 1;
        topo.clear();
        topo.push_back(root);
        uint8_t inv = 0;
        for (size_t qi = 0; qi < topo.size(); qi++) {
            int u = topo[qi];
            if (u < g_base) continue;
            int g = u - g_base;
            uint8_t tp = c.type[g];
            uint8_t pu = par[u];
            int a = c.in0[g];
            if (pu) {
                par[a] ^= 1u;
                if (tp == 6) inv ^= 1u;
                else {
                    par[c.in1[g]] ^= 1u;
                    if (tp == 5) inv ^= 1u;
                }
            }
            if (--outdeg[a] == 0) topo.push_back(a);
            if (tp != 6) {
                int b = c.in1[g];
                if (--outdeg[b] == 0) topo.push_back(b);
            }
        }

        PureXorOut px{};
        px.out_idx = j;
        for (int s : leaves) {
            if (!par[s]) continue;
            if (s == 1) inv ^= 1u;
            else if (s >= ff_base) px.ff_idx.push_back(s - ff_base);
            else if (s >= 2) px.pi_idx.push_back(s - 2);
        }
        px.inv = inv;
        is_pure_xor[j] = 1;
        out_list.push_back(std::move(px));
    }
}

static inline void eval_pure_xor_outs(const std::vector<PureXorOut>& outs, uint8_t* state, const uint8_t* ff_cur, int32_t off_out) {
    if (outs.empty()) return;
    const __m256i all1 = _mm256_set1_epi64x(-1LL);
    for (const auto& px : outs) {
        __m256i a0 = px.inv ? all1 : _mm256_setzero_si256();
        __m256i a1 = _mm256_setzero_si256();
        __m256i a2 = _mm256_setzero_si256();
        __m256i a3 = _mm256_setzero_si256();
        if (px.ff_contig_start >= 0) {
            const __m256i* p = reinterpret_cast<const __m256i*>(ff_cur) + px.ff_contig_start;
            const int nf = px.ff_contig_len;
            int i = 0;
            for (; i + 4 <= nf; i += 4) {
                a0 = _mm256_xor_si256(a0, _mm256_load_si256(p + i));
                a1 = _mm256_xor_si256(a1, _mm256_load_si256(p + i + 1));
                a2 = _mm256_xor_si256(a2, _mm256_load_si256(p + i + 2));
                a3 = _mm256_xor_si256(a3, _mm256_load_si256(p + i + 3));
            }
            for (; i < nf; i++) {
                a0 = _mm256_xor_si256(a0, _mm256_load_si256(p + i));
            }
        } else {
            const int nf = (int)px.ff_disp.size();
            const int32_t* fd = px.ff_disp.data();
            int i = 0;
            for (; i + 4 <= nf; i += 4) {
                a0 = _mm256_xor_si256(a0, _mm256_load_si256(reinterpret_cast<const __m256i*>(ff_cur + fd[i])));
                a1 = _mm256_xor_si256(a1, _mm256_load_si256(reinterpret_cast<const __m256i*>(ff_cur + fd[i + 1])));
                a2 = _mm256_xor_si256(a2, _mm256_load_si256(reinterpret_cast<const __m256i*>(ff_cur + fd[i + 2])));
                a3 = _mm256_xor_si256(a3, _mm256_load_si256(reinterpret_cast<const __m256i*>(ff_cur + fd[i + 3])));
            }
            for (; i < nf; i++) {
                a0 = _mm256_xor_si256(a0, _mm256_load_si256(reinterpret_cast<const __m256i*>(ff_cur + fd[i])));
            }
        }
        for (int32_t pd : px.pi_disp) {
            a0 = _mm256_xor_si256(a0, _mm256_load_si256(reinterpret_cast<const __m256i*>(state + pd)));
        }
        __m256i res = _mm256_xor_si256(_mm256_xor_si256(a0, a1), _mm256_xor_si256(a2, a3));
        _mm256_store_si256(reinterpret_cast<__m256i*>(state + off_out + px.out_idx * 32), res);
    }
}

static constexpr int RF_WG_MIN_K = 9;

struct RFReadPort {
    int32_t sel_sig[9];
    ArithMacro::InRef sel_ref[9];

    struct RawRMTap {
        uint16_t base_r;
        uint8_t k;
        uint8_t bit;
        int32_t mout_idx;
    };
    std::vector<RawRMTap> raw_taps;

    // Runtime resolved
    int32_t root_disp[64];
    uint8_t root_is_ff[64];
    uint8_t root_active[64];
    bool any_root_active = false;

    struct RMTap {
        uint16_t base_r;
        uint8_t bit;
        uint8_t is_ff_nxt;
        int32_t out_disp;
    };
    std::vector<RMTap> s0_taps_k[8]; // rare stage-0 k = 2..7
    std::vector<RMTap> s2_taps_k2;   // stage-2 k = 2 (sorted by bit, base_r)
    std::vector<RMTap> s2_taps_k3;   // stage-2 k = 3
    std::vector<RMTap> s2_taps_k4;   // stage-2 k = 4
    std::vector<RMTap> s2_taps_k5;   // stage-2 k = 5
    std::vector<RMTap> s2_taps_k6;   // stage-2 k = 6
    std::vector<RMTap> s2_taps_k7;   // stage-2 k = 7
    uint8_t max_s0_k = 0;
    uint8_t max_s2_k = 0;

    struct RMWordTap {
        uint8_t bit;
        uint8_t is_ff_nxt;
        int32_t out_disp;
        int32_t flat_idx; // index into flat wg_out[c][flat_idx]
    };
    struct RMWordGroup {
        uint16_t base_r;
        uint8_t k;
        uint16_t tap_start, tap_end;
    };
    std::vector<RMWordGroup> word_groups;
    std::vector<RMWordTap> word_taps;
};

struct RFWritePort {
    int32_t we_sig = 0;
    uint8_t we_neg = 0;
    int32_t addr_sig[9];
    uint8_t addr_inv[9];
    std::vector<int32_t> wdata_sig; // size W
    uint8_t dec_in_s0 = 0;          // 1 if any dec_tap is needed by Stage 1; else computed in RF_WRITE!

    struct RawDecTap {
        uint8_t depth; // 1..logR
        uint16_t idx;
        int32_t mout_idx;
    };
    std::vector<RawDecTap> raw_dec_taps;

    // Runtime resolved
    ArithMacro::InRef we_ref;
    ArithMacro::InRef addr_ref[9];
    std::vector<ArithMacro::InRef> wdata_ref; // size W

    struct DecTap {
        uint8_t depth;
        uint16_t idx;
        uint8_t is_ff_nxt;
        int32_t out_disp;
    };
    std::vector<DecTap> dec_taps;
    int32_t dec_tap_lvl_start[11]; // indexed by depth 1..logR
};

struct RFBitMajorTap {
    uint16_t base_r;
    uint8_t rp;
    uint8_t is_ff_nxt;
    int32_t out_disp;
};

struct RegFileInfo {
    bool active = false;
    int R = 0, W = 0, P = 0, logR = 0;
    int rf_stride = 0;
    std::vector<std::vector<int32_t>> regs; // [R][W] -> original FF id
    std::vector<uint8_t> is_rf_ff;          // size F
    std::vector<uint8_t> gate_owner;        // size G: 0=scalar, 1=rmux, 2=wmux, 3=dec
    std::vector<int32_t> sig_to_mout;       // size N: mout_idx or -1
    int num_mouts = 0;

    std::vector<RFReadPort> read_ports;
    std::vector<RFWritePort> write_ports;
    bool any_dec_in_s0 = false;

    // Flat word-group tap output destinations (for 8x8 AVX2 transpose in s0!)
    struct WGDst {
        uint8_t is_ff_nxt;
        int32_t out_disp;
    };
    std::vector<WGDst> flat_wg_dst;

    std::vector<uint8_t> mout_is_s2_rmux; // size num_mouts: 1 if deferred to Stage 2-pre!

    // Bit-blocked Stage-2-pre read-MUX plan (keeps s2_bblk * R * 32B <= 16KB L1d-hot across all read ports!)
    struct S2PortBlk {
        std::vector<RFReadPort::RMTap> k2, k3, k4, k5, k6, k7;
        uint8_t max_k = 0;
    };
    int s2_bblk = 4;
    int s2_nblks = 0;
    std::vector<S2PortBlk> s2_pbs; // [blk * num_rp + pi]

    struct RawWMTap {
        uint16_t r;
        uint8_t b;
        uint8_t port; // 0 = outermost, P-1 = innermost
        int32_t mout_idx;
    };
    std::vector<RawWMTap> raw_wmux_taps;

    // Runtime resolved write-MUX taps grouped by (b, p), each storing target register r!
    struct WMTap {
        uint16_t r;
        uint8_t is_ff_nxt;
        int32_t out_disp;
    };
    std::vector<WMTap> wmux_taps;
    std::vector<int32_t> wmux_tap_start; // size W*P + 1, indexed by b * P + p
};

static RegFileInfo extract_regfile_macro(const Circuit& c) {
    RegFileInfo rf;
    const int I = c.I, F = c.F, G = c.G;
    if (G < 5000 || F < 64) return rf;

    int cnt_mux = 0;
    for (int g = 0; g < G; g++) if (c.type[g] == 7) cnt_mux++;
    if (cnt_mux * 10 < G * 3) return rf;

    const int ff_base = 2 + I;
    const int g_base = 2 + I + F;
    const int N = g_base + G;

    // 1. Detect write-MUX chains from c.d[f] (flat buffer, zero per-FF heap allocs!)
    struct WNode { int32_t sel, wd, g; };
    std::vector<WNode> ff_ch_flat;
    ff_ch_flat.reserve((size_t)F * 16);
    std::vector<int32_t> ff_ch_off(F, -1);
    std::vector<uint8_t> ff_ch_len(F, 0);
    std::vector<int> valid_ffs;
    valid_ffs.reserve(F);
    WNode tmp_ch[64];
    for (int f = 0; f < F; f++) {
        int cur = c.d[f];
        int len = 0;
        bool ok = false;
        while (cur >= g_base && len < 64) {
            int g = cur - g_base;
            if (c.type[g] != 7) break;
            tmp_ch[len++] = { c.in0[g], c.in2[g], g };
            if (c.in1[g] == ff_base + f) { ok = true; break; }
            cur = c.in1[g];
        }
        if (ok && len >= 4) {
            ff_ch_off[f] = (int32_t)ff_ch_flat.size();
            ff_ch_len[f] = (uint8_t)len;
            ff_ch_flat.insert(ff_ch_flat.end(), tmp_ch, tmp_ch + len);
            valid_ffs.push_back(f);
        }
    }
    if (valid_ffs.size() < 256) return rf;

    // Group valid FFs by identical write-selector tuple!
    std::sort(valid_ffs.begin(), valid_ffs.end(), [&](int a, int b) {
        int la = ff_ch_len[a], lb = ff_ch_len[b];
        if (la != lb) return la < lb;
        const WNode* ca = &ff_ch_flat[ff_ch_off[a]];
        const WNode* cb = &ff_ch_flat[ff_ch_off[b]];
        for (int i = 0; i < la; i++)
            if (ca[i].sel != cb[i].sel) return ca[i].sel < cb[i].sel;
        return a < b;
    });

    std::vector<std::vector<int32_t>> regs;
    for (size_t i = 0; i < valid_ffs.size(); ) {
        size_t j = i + 1;
        int li = ff_ch_len[valid_ffs[i]];
        const WNode* ci = &ff_ch_flat[ff_ch_off[valid_ffs[i]]];
        while (j < valid_ffs.size()) {
            if ((int)ff_ch_len[valid_ffs[j]] != li) break;
            const WNode* cj = &ff_ch_flat[ff_ch_off[valid_ffs[j]]];
            bool same = true;
            for (int k = 0; k < li; k++) {
                if (cj[k].sel != ci[k].sel) { same = false; break; }
            }
            if (!same) break;
            j++;
        }
        std::vector<int32_t> grp;
        grp.reserve(j - i);
        for (size_t k = i; k < j; k++) grp.push_back(valid_ffs[k]);
        std::sort(grp.begin(), grp.end());
        regs.push_back(std::move(grp));
        i = j;
    }

    const int R = (int)regs.size();
    if (R < 16 || R > 512 || (R & (R - 1)) != 0) return rf;
    const int logR = __builtin_ctz(R);
    const int W = (int)regs[0].size();
    if (W != 16 && W != 32 && W != 64) return rf;
    const int P = (int)ff_ch_len[regs[0][0]];
    if (P < 4 || P > 32) return rf;

    std::sort(regs.begin(), regs.end(), [](const auto& a, const auto& b) { return a[0] < b[0]; });
    for (int r = 0; r < R; r++) {
        if ((int)regs[r].size() != W) return rf;
        if ((int)ff_ch_len[regs[r][0]] != P) return rf;
    }

    // Verify shared W-bit write-data across all R registers for every write port!
    rf.write_ports.resize(P);
    for (int p = 0; p < P; p++) {
        rf.write_ports[p].wdata_sig.resize(W);
        for (int b = 0; b < W; b++) {
            int32_t wd0 = ff_ch_flat[ff_ch_off[regs[0][b]] + p].wd;
            for (int r = 1; r < R; r++) {
                if (ff_ch_flat[ff_ch_off[regs[r][b]] + p].wd != wd0) return rf;
            }
            rf.write_ports[p].wdata_sig[b] = wd0;
        }
    }

    rf.gate_owner.assign(G, 0);
    // Record wmux gate -> (r, b, p)
    struct WMGateInfo { uint16_t r; uint8_t b; uint8_t p; };
    std::vector<WMGateInfo> wm_info;
    std::vector<int32_t> wm_gates;
    wm_gates.reserve((size_t)R * W * P);
    wm_info.reserve((size_t)R * W * P);
    for (int r = 0; r < R; r++) {
        for (int b = 0; b < W; b++) {
            const WNode* ch = &ff_ch_flat[ff_ch_off[regs[r][b]]];
            for (int p = 0; p < P; p++) {
                int g = ch[p].g;
                if (rf.gate_owner[g] != 0) return rf;
                rf.gate_owner[g] = 2;
                wm_gates.push_back(g);
                wm_info.push_back({ (uint16_t)r, (uint8_t)b, (uint8_t)p });
            }
        }
    }

    // 2. Parse & verify write address decoders for all P write ports!
    struct Leaf { int32_t sig; uint8_t neg; };
    auto parse_leaf = [&](int u, Leaf& out_l) -> bool {
        if (u < g_base) { out_l = { u, 0 }; return true; }
        int g = u - g_base;
        if (c.type[g] == 6 && c.in0[g] < g_base) { out_l = { c.in0[g], 1 }; return true; }
        return false;
    };

    for (int p = 0; p < P; p++) {
        std::vector<std::array<int32_t, 10>> ch_g(R);
        std::vector<std::array<Leaf, 10>> ch_leaf(R);
        std::vector<Leaf> bot0(R), bot1(R);

        for (int r = 0; r < R; r++) {
            int cur = ff_ch_flat[ff_ch_off[regs[r][0]] + p].sel;
            for (int step = logR; step >= 2; step--) {
                if (cur < g_base) return rf;
                int g = cur - g_base;
                if (c.type[g] != 0) return rf; // must be AND
                int u = c.in0[g], v = c.in1[g];
                Leaf lu{}, lv{};
                bool u_leaf = parse_leaf(u, lu);
                bool v_leaf = parse_leaf(v, lv);
                if (u_leaf && !v_leaf && v >= g_base && c.type[v - g_base] == 0) {
                    ch_g[r][step] = g;
                    ch_leaf[r][step] = lu;
                    cur = v;
                } else if (v_leaf && !u_leaf && u >= g_base && c.type[u - g_base] == 0) {
                    ch_g[r][step] = g;
                    ch_leaf[r][step] = lv;
                    cur = u;
                } else {
                    return rf;
                }
            }
            if (cur < g_base) return rf;
            int g1 = cur - g_base;
            if (c.type[g1] != 0) return rf;
            if (!parse_leaf(c.in0[g1], bot0[r]) || !parse_leaf(c.in1[g1], bot1[r])) return rf;
            ch_g[r][1] = g1;
        }

        // Verify WE (step == logR) and upper address bits (step == 2..logR-1)
        auto& wp = rf.write_ports[p];
        wp.we_sig = ch_leaf[0][logR].sig;
        wp.we_neg = ch_leaf[0][logR].neg;
        for (int r = 1; r < R; r++) {
            if (ch_leaf[r][logR].sig != wp.we_sig || ch_leaf[r][logR].neg != wp.we_neg) return rf;
        }
        for (int d = 2; d < logR; d++) {
            wp.addr_sig[d] = ch_leaf[0][d].sig;
            wp.addr_inv[d] = (uint8_t)(ch_leaf[0][d].neg ^ 1u); // if neg==1 at r=0 (bit=0), normal polarity (inv=0)
            for (int r = 0; r < R; r++) {
                uint8_t exp_neg = (uint8_t)((((r >> d) & 1) ^ wp.addr_inv[d]) ^ 1u);
                if (ch_leaf[r][d].sig != wp.addr_sig[d] || ch_leaf[r][d].neg != exp_neg) return rf;
            }
        }
        // Identify d=0 and d=1 from r=0 vs r=1
        auto eq_leaf = [](Leaf a, Leaf b) { return a.sig == b.sig && a.neg == b.neg; };
        auto flip_leaf = [](Leaf a) { return Leaf{ a.sig, (uint8_t)(a.neg ^ 1u) }; };
        Leaf l_bit0{}, l_bit1{};
        if (eq_leaf(bot0[1], flip_leaf(bot0[0])) && eq_leaf(bot1[1], bot1[0])) {
            l_bit0 = bot0[0]; l_bit1 = bot1[0];
        } else if (eq_leaf(bot1[1], flip_leaf(bot0[0])) && eq_leaf(bot0[1], bot1[0])) {
            l_bit0 = bot0[0]; l_bit1 = bot1[0];
        } else if (eq_leaf(bot0[1], flip_leaf(bot1[0])) && eq_leaf(bot1[1], bot0[0])) {
            l_bit0 = bot1[0]; l_bit1 = bot0[0];
        } else if (eq_leaf(bot1[1], flip_leaf(bot1[0])) && eq_leaf(bot0[1], bot0[0])) {
            l_bit0 = bot1[0]; l_bit1 = bot0[0];
        } else {
            return rf;
        }
        wp.addr_sig[0] = l_bit0.sig; wp.addr_inv[0] = (uint8_t)(l_bit0.neg ^ 1u);
        wp.addr_sig[1] = l_bit1.sig; wp.addr_inv[1] = (uint8_t)(l_bit1.neg ^ 1u);
        for (int r = 0; r < R; r++) {
            Leaf e0 = { wp.addr_sig[0], (uint8_t)(((r & 1) ^ wp.addr_inv[0]) ^ 1u) };
            Leaf e1 = { wp.addr_sig[1], (uint8_t)((((r >> 1) & 1) ^ wp.addr_inv[1]) ^ 1u) };
            bool m_dir = eq_leaf(bot0[r], e0) && eq_leaf(bot1[r], e1);
            bool m_swp = eq_leaf(bot0[r], e1) && eq_leaf(bot1[r], e0);
            if (!m_dir && !m_swp) return rf;
        }

        // Verify decoder AND gates do not collide with write-MUX gates (keep dec gates unclaimed so JIT computes tapped decs directly with zero mout!)
        for (int r = 0; r < R; r++) {
            for (int step = 1; step <= logR; step++) {
                if (rf.gate_owner[ch_g[r][step]] != 0) return rf;
            }
        }
    }

    // 3. Extract full binary Read-MUX trees (8-thread parallel Pass 1..logR & parallel port tree walks!)
    std::vector<int16_t> ff_to_r(F, -1);
    std::vector<int8_t> ff_to_b(F, -1);
    rf.is_rf_ff.assign(F, 0);
    for (int r = 0; r < R; r++) {
        for (int b = 0; b < W; b++) {
            int f = regs[r][b];
            ff_to_r[f] = (int16_t)r;
            ff_to_b[f] = (int8_t)b;
            rf.is_rf_ff[f] = 1;
        }
    }

    struct SelNode { int32_t parent; int32_t sel_sig; };
    std::vector<SelNode> sel_nodes;
    sel_nodes.reserve(2048);

    struct DirPairHash {
        struct Entry { uint64_t key; int32_t val; };
        std::vector<Entry> tab;
        uint32_t mask = 0;
        size_t cnt = 0;
        void init(size_t sz) { tab.assign(sz, { ~0ULL, -1 }); mask = (uint32_t)(sz - 1); cnt = 0; }
        void grow() {
            size_t nsz = tab.size() * 2;
            std::vector<Entry> ntab(nsz, { ~0ULL, -1 });
            uint32_t nmask = (uint32_t)(nsz - 1);
            for (const auto& e : tab) {
                if (e.key == ~0ULL) continue;
                uint64_t h = e.key ^ (e.key >> 33); h *= 0xFF51AFD7ED558CCDULL; h ^= h >> 33;
                uint32_t idx = (uint32_t)h & nmask;
                while (ntab[idx].key != ~0ULL) idx = (idx + 1) & nmask;
                ntab[idx] = e;
            }
            tab.swap(ntab);
            mask = nmask;
        }
        inline int32_t get_or_add(int32_t p, int32_t s, std::vector<SelNode>& nodes) {
            if ((cnt + 1) * 2 > tab.size()) grow();
            uint64_t k = ((uint64_t)(uint32_t)(p + 1) << 32) | (uint32_t)s;
            uint64_t h = k ^ (k >> 33); h *= 0xFF51AFD7ED558CCDULL; h ^= h >> 33;
            uint32_t idx = (uint32_t)h & mask;
            while (tab[idx].key != ~0ULL) {
                if (tab[idx].key == k) return tab[idx].val;
                idx = (idx + 1) & mask;
            }
            int32_t id = (int32_t)nodes.size();
            nodes.push_back({ p, s });
            tab[idx] = { k, id };
            cnt++;
            return id;
        }
    } sel_map;
    sel_map.init(1u << 12);

    struct MuxTag { uint16_t base_r; uint8_t bit; uint8_t k; int32_t sel_id; };
    std::unique_ptr<MuxTag[]> mtag_up(new MuxTag[G]);
    MuxTag* mtag = mtag_up.get();

    const uint8_t* tp_p = c.type.data();
    const int* in0_p = c.in0.data();
    const int* in1_p = c.in1.data();
    const int* in2_p = c.in2.data();
    const uint8_t* own_p = rf.gate_owner.data();
    const int16_t* f2r_p = ff_to_r.data();
    const int8_t* f2b_p = ff_to_b.data();

    // Pass 1 (8-thread parallel): clear mtag, tag level-1 MUXes directly using s0 as sel_id, collect rem_mux!
    constexpr int NT_RF = 8;
    std::vector<int32_t> rem_parts[NT_RF];
    std::vector<int32_t> full_roots;
    full_roots.reserve(4096);
    #pragma omp parallel num_threads(NT_RF)
    {
        int tid = omp_get_thread_num();
        int g0 = (int)((int64_t)G * tid / NT_RF);
        int g1 = (int)((int64_t)G * (tid + 1) / NT_RF);
        std::memset(mtag + g0, 0, (size_t)(g1 - g0) * sizeof(MuxTag));
        auto& rp = rem_parts[tid];
        rp.reserve((size_t)(cnt_mux / (2 * NT_RF)) + 256);
        for (int g = g0; g < g1; g++) {
            if (tp_p[g] != 7 || own_p[g] != 0 || in0_p[g] >= g_base) continue;
            int a = in1_p[g], b = in2_p[g];
            if (a >= ff_base && a < g_base && b >= ff_base && b < g_base) {
                int ra = f2r_p[a - ff_base], rb = f2r_p[b - ff_base];
                int ba = f2b_p[a - ff_base], bb = f2b_p[b - ff_base];
                if (ra >= 0 && ba == bb && rb == ra + 1 && (ra & 1) == 0) {
                    mtag[g] = { (uint16_t)ra, (uint8_t)ba, 1, in0_p[g] };
                }
            } else if (a >= g_base && b >= g_base) {
                rp.push_back(g);
            }
        }
    }
    size_t rem_tot = 0, rem_off[NT_RF + 1];
    rem_off[0] = 0;
    for (int t = 0; t < NT_RF; t++) { rem_tot += rem_parts[t].size(); rem_off[t + 1] = rem_tot; }
    std::vector<int32_t> rem_mux(rem_tot);
    #pragma omp parallel for schedule(static) num_threads(NT_RF)
    for (int t = 0; t < NT_RF; t++) {
        if (!rem_parts[t].empty())
            std::memcpy(rem_mux.data() + rem_off[t], rem_parts[t].data(), rem_parts[t].size() * sizeof(int32_t));
    }

    // Passes 2 .. logR (8-thread parallel scan, L1d-hot sel_map assign!)
    struct PassHit { int32_t g; uint16_t base_r; uint8_t bit; int32_t parent_sid; int32_t sel_s; };
    std::vector<PassHit> hit_parts[NT_RF];
    std::vector<int32_t> lvl1_sel(g_base, -1);

    for (int pass = 2; pass <= logR && !rem_mux.empty(); pass++) {
        const int prev_k = pass - 1;
        const int step = 1 << prev_k;
        const int align_mask = (step << 1) - 1;
        const size_t rsz = rem_mux.size();
        const int32_t* rm_p = rem_mux.data();

        #pragma omp parallel num_threads(NT_RF)
        {
            int tid = omp_get_thread_num();
            size_t i0 = rsz * (size_t)tid / NT_RF;
            size_t i1 = rsz * (size_t)(tid + 1) / NT_RF;
            auto& hp = hit_parts[tid]; hp.clear();
            auto& np = rem_parts[tid]; np.clear();
            for (size_t i = i0; i < i1; i++) {
                int g = rm_p[i];
                const MuxTag& ta = mtag[in1_p[g] - g_base];
                const MuxTag& tb = mtag[in2_p[g] - g_base];
                if (ta.k == prev_k && tb.k == prev_k) {
                    if (ta.bit == tb.bit && ta.sel_id == tb.sel_id &&
                        tb.base_r == ta.base_r + step && (ta.base_r & align_mask) == 0) {
                        hp.push_back({ g, ta.base_r, ta.bit, ta.sel_id, in0_p[g] });
                    }
                } else if (ta.k == 0 || tb.k == 0) {
                    np.push_back(g);
                }
            }
        }
        const uint8_t nk = (uint8_t)pass;
        for (int t = 0; t < NT_RF; t++) {
            for (const auto& h : hit_parts[t]) {
                int32_t psid = h.parent_sid;
                if (pass == 2) {
                    int32_t l1 = lvl1_sel[psid];
                    if (l1 < 0) { l1 = sel_map.get_or_add(-1, psid, sel_nodes); lvl1_sel[psid] = l1; }
                    psid = l1;
                }
                int32_t sid = sel_map.get_or_add(psid, h.sel_s, sel_nodes);
                mtag[h.g] = { h.base_r, h.bit, nk, sid };
                if (pass == logR) full_roots.push_back(h.g);
            }
        }
        rem_tot = 0; rem_off[0] = 0;
        for (int t = 0; t < NT_RF; t++) { rem_tot += rem_parts[t].size(); rem_off[t + 1] = rem_tot; }
        rem_mux.resize(rem_tot);
        if (rem_tot > 0) {
            #pragma omp parallel for schedule(static) num_threads(NT_RF)
            for (int t = 0; t < NT_RF; t++) {
                if (!rem_parts[t].empty())
                    std::memcpy(rem_mux.data() + rem_off[t], rem_parts[t].data(), rem_parts[t].size() * sizeof(int32_t));
            }
        }
    }

    // Group full_roots by sel_id -> collect candidate read ports, walk trees in parallel!
    std::sort(full_roots.begin(), full_roots.end(), [&](int a, int b) {
        if (mtag[a].sel_id != mtag[b].sel_id) return mtag[a].sel_id < mtag[b].sel_id;
        return mtag[a].bit < mtag[b].bit;
    });

    struct PortCand { int32_t sid; int32_t roots[64]; };
    std::vector<PortCand> pcands;
    pcands.reserve(128);
    for (size_t i = 0; i < full_roots.size(); ) {
        size_t j = i + 1;
        int32_t sid = mtag[full_roots[i]].sel_id;
        while (j < full_roots.size() && mtag[full_roots[j]].sel_id == sid) j++;
        if ((int)(j - i) == W) {
            bool ok = true;
            for (int b = 0; b < W; b++) if (mtag[full_roots[i + b]].bit != b) { ok = false; break; }
            if (ok) {
                PortCand pc{}; pc.sid = sid;
                for (int b = 0; b < W; b++) pc.roots[b] = full_roots[i + b];
                pcands.push_back(pc);
            }
        }
        i = j;
    }

    const int n_pc = (int)pcands.size();
    std::vector<std::vector<int32_t>> port_gs(n_pc);
    std::vector<uint8_t> port_ok(n_pc, 0);
    if (n_pc > 0) {
        #pragma omp parallel for schedule(static) num_threads(std::min(8, n_pc))
        for (int pi = 0; pi < n_pc; pi++) {
            auto& gs = port_gs[pi];
            gs.reserve((size_t)W * (R - 1));
            std::vector<int32_t> stk;
            stk.reserve(R * 2);
            bool ok = true;
            for (int b = 0; b < W && ok; b++) {
                stk.clear();
                stk.push_back(pcands[pi].roots[b]);
                while (!stk.empty()) {
                    int g = stk.back(); stk.pop_back();
                    if (own_p[g] != 0) { ok = false; break; }
                    gs.push_back(g);
                    if (mtag[g].k > 1) {
                        stk.push_back(in1_p[g] - g_base);
                        stk.push_back(in2_p[g] - g_base);
                    }
                }
            }
            port_ok[pi] = ok ? 1 : 0;
        }
    }

    std::vector<int> valid_rp_idx;
    valid_rp_idx.reserve(n_pc);
    for (int pi = 0; pi < n_pc; pi++) {
        if (!port_ok[pi]) continue;
        bool ok = true;
        for (int g : port_gs[pi]) if (rf.gate_owner[g] != 0) { ok = false; break; }
        if (!ok) continue;
        RFReadPort rp{};
        int32_t cur_sid = pcands[pi].sid;
        for (int d = logR - 1; d >= 0; d--) {
            rp.sel_sig[d] = sel_nodes[cur_sid].sel_sig;
            cur_sid = sel_nodes[cur_sid].parent;
        }
        rf.read_ports.push_back(std::move(rp));
        for (int g : port_gs[pi]) rf.gate_owner[g] = 1;
        valid_rp_idx.push_back(pi);
    }

    const int num_rp = (int)rf.read_ports.size();
    if (num_rp < 4) return rf;

    // 4. Parallel sig_ext_used + unclaim tapped k<=2 rmuxes (and their k=1 children!) -> cuts mout state by ~300KB!
    std::vector<uint8_t> sig_ext_used(N, 0);
    uint8_t* seu = sig_ext_used.data();
    for (int f = 0; f < F; f++) if (!rf.is_rf_ff[f]) seu[c.d[f]] = 1;
    for (int x : c.out) seu[x] = 1;
    for (int p = 0; p < P; p++)
        for (int b = 0; b < W; b++)
            seu[rf.write_ports[p].wdata_sig[b]] = 1;
    #pragma omp parallel for schedule(static) num_threads(8)
    for (int g = 0; g < G; g++) {
        if (own_p[g] != 0) continue;
        int a = in0_p[g], b = in1_p[g], k = in2_p[g];
        if (a >= 0) seu[a] = 1;
        if (b >= 0) seu[b] = 1;
        if (k >= 0) seu[k] = 1;
    }

    // Per-port parallel tap collection & k<=2 unclaim (ports are 100% vertex-disjoint -> zero races!)
    struct RMTapG { uint16_t base_r; uint8_t k, bit; int32_t g; };
    std::vector<std::vector<RMTapG>> rp_taps_g(num_rp);
    uint8_t* own_mut = rf.gate_owner.data();
    #pragma omp parallel for schedule(static) num_threads(std::min(8, num_rp))
    for (int rpi = 0; rpi < num_rp; rpi++) {
        const auto& gs = port_gs[valid_rp_idx[rpi]];
        auto& out = rp_taps_g[rpi];
        out.reserve(512);
        for (int g : gs) {
            if (!seu[g_base + g]) continue;
            const MuxTag& mt = mtag[g];
            if (mt.k <= 2) {
                own_mut[g] = 0;
                if (mt.k == 2) {
                    own_mut[in1_p[g] - g_base] = 0;
                    own_mut[in2_p[g] - g_base] = 0;
                }
            } else {
                out.push_back({ mt.base_r, mt.k, mt.bit, g });
            }
        }
    }

    rf.sig_to_mout.assign(N, -1);
    int next_mout = 0;
    for (int rpi = 0; rpi < num_rp; rpi++) {
        auto& rt_dst = rf.read_ports[rpi].raw_taps;
        rt_dst.reserve(rp_taps_g[rpi].size());
        for (const auto& t : rp_taps_g[rpi]) {
            int mo = next_mout++;
            rf.sig_to_mout[g_base + t.g] = mo;
            rt_dst.push_back({ t.base_r, t.k, t.bit, mo });
        }
    }
    for (size_t i = 0; i < wm_gates.size(); i++) {
        int g = wm_gates[i];
        if (seu[g_base + g]) {
            int mo = next_mout++;
            rf.sig_to_mout[g_base + g] = mo;
            rf.raw_wmux_taps.push_back({ wm_info[i].r, wm_info[i].b, wm_info[i].p, mo });
        }
    }
    rf.num_mouts = next_mout;

    rf.R = R;
    rf.W = W;
    rf.P = P;
    rf.logR = logR;
    rf.rf_stride = R + 1;
    rf.regs = std::move(regs);
    rf.active = true;
    return rf;
}

static inline void compute_write_port_dec_s0(const RFWritePort& wp, int R, int logR,
                                             const uint8_t* const in_bases[2], uint8_t* const out_bases[2],
                                             __m256i* sel_p, uint8_t* wa_p, __m256i& we_out, __m256i dec_lvl[2][512]) {
    const __m256i all1 = _mm256_set1_epi64x(-1LL);
    __m256i a_vec[8];
    for (int d = 0; d < logR; d++) a_vec[d] = load_in_vec(in_bases, wp.addr_ref[d]);
    for (int d = logR; d < 8; d++) a_vec[d] = _mm256_setzero_si256();
    pack8_vecs_to_u8(a_vec, wa_p);

    __m256i we_v = load_in_vec(in_bases, wp.we_ref);
    we_out = we_v;

    __m256i na0 = _mm256_xor_si256(a_vec[0], all1);
    __m256i na1 = _mm256_xor_si256(a_vec[1], all1);
    dec_lvl[0][0] = _mm256_and_si256(na0, na1);
    dec_lvl[0][1] = _mm256_and_si256(a_vec[0], na1);
    dec_lvl[0][2] = _mm256_and_si256(na0, a_vec[1]);
    dec_lvl[0][3] = _mm256_and_si256(a_vec[0], a_vec[1]);

    int cur = 0;
    for (int ti = wp.dec_tap_lvl_start[1]; ti < wp.dec_tap_lvl_start[2]; ti++) {
        const auto& tp = wp.dec_taps[ti];
        _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp), dec_lvl[cur][tp.idx]);
    }
    for (int d = 2; d < logR; d++) {
        int nxt = cur ^ 1;
        int half = 1 << d;
        __m256i ad = a_vec[d];
        __m256i* src = dec_lvl[cur];
        __m256i* dst = dec_lvl[nxt];
        for (int j = 0; j < half; j++) {
            dst[j]        = _mm256_andnot_si256(ad, src[j]);
            dst[j + half] = _mm256_and_si256(ad, src[j]);
        }
        cur = nxt;
        for (int ti = wp.dec_tap_lvl_start[d]; ti < wp.dec_tap_lvl_start[d + 1]; ti++) {
            const auto& tp = wp.dec_taps[ti];
            _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp), dst[tp.idx]);
        }
    }
    const __m256i* top = dec_lvl[cur];
    for (int r = 0; r < R; r++) sel_p[r] = _mm256_and_si256(top[r], we_v);
    for (int ti = wp.dec_tap_lvl_start[logR]; ti < wp.dec_tap_lvl_start[logR + 1]; ti++) {
        const auto& tp = wp.dec_taps[ti];
        _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp), sel_p[tp.idx]);
    }
}

// Fused write-port decoder for RF_WRITE: skips final full dec_lvl write/read & compacts non-zero (r, sp) directly!
static inline void compute_write_port_dec_compact(const RFWritePort& wp, int R, int logR,
                                                  const uint8_t* const in_bases[2], uint8_t* const out_bases[2],
                                                  uint8_t* wa_p, __m256i& we_out, __m256i dec_lvl[2][256],
                                                  uint16_t* act_r_flat, __m256i* act_sel, int32_t& act_tot) {
    const __m256i all1 = _mm256_set1_epi64x(-1LL);
    __m256i a_vec[8];
    for (int d = 0; d < logR; d++) a_vec[d] = load_in_vec(in_bases, wp.addr_ref[d]);
    for (int d = logR; d < 8; d++) a_vec[d] = _mm256_setzero_si256();
    pack8_vecs_to_u8(a_vec, wa_p);

    __m256i we_v = load_in_vec(in_bases, wp.we_ref);
    we_out = we_v;

    __m256i na0 = _mm256_xor_si256(a_vec[0], all1);
    __m256i na1 = _mm256_xor_si256(a_vec[1], all1);
    dec_lvl[0][0] = _mm256_and_si256(na0, na1);
    dec_lvl[0][1] = _mm256_and_si256(a_vec[0], na1);
    dec_lvl[0][2] = _mm256_and_si256(na0, a_vec[1]);
    dec_lvl[0][3] = _mm256_and_si256(a_vec[0], a_vec[1]);

    int cur = 0;
    for (int ti = wp.dec_tap_lvl_start[1]; ti < wp.dec_tap_lvl_start[2]; ti++) {
        const auto& tp = wp.dec_taps[ti];
        _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp), dec_lvl[cur][tp.idx]);
    }
    for (int d = 2; d < logR - 1; d++) {
        int nxt = cur ^ 1;
        int half = 1 << d;
        __m256i ad = a_vec[d];
        __m256i* src = dec_lvl[cur];
        __m256i* dst = dec_lvl[nxt];
        for (int j = 0; j < half; j++) {
            dst[j]        = _mm256_andnot_si256(ad, src[j]);
            dst[j + half] = _mm256_and_si256(ad, src[j]);
        }
        cur = nxt;
        for (int ti = wp.dec_tap_lvl_start[d]; ti < wp.dec_tap_lvl_start[d + 1]; ti++) {
            const auto& tp = wp.dec_taps[ti];
            _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp), dst[tp.idx]);
        }
    }

    // Fuse final address bit d = logR - 1 with we_v!
    const int half = R >> 1;
    const __m256i* src = dec_lvl[cur];
    const __m256i ad = a_vec[logR - 1];
    const __m256i we_na = _mm256_andnot_si256(ad, we_v);
    const __m256i we_a  = _mm256_and_si256(ad, we_v);

    if (wp.dec_taps.empty()) {
        for (int r = 0; r < half; r++) {
            __m256i sp = _mm256_and_si256(src[r], we_na);
            if (!_mm256_testz_si256(sp, sp)) {
                act_r_flat[act_tot] = (uint16_t)r;
                act_sel[act_tot] = sp;
                act_tot++;
            }
        }
        for (int r = 0; r < half; r++) {
            __m256i sp = _mm256_and_si256(src[r], we_a);
            if (!_mm256_testz_si256(sp, sp)) {
                act_r_flat[act_tot] = (uint16_t)(r + half);
                act_sel[act_tot] = sp;
                act_tot++;
            }
        }
        return;
    }

    for (int ti = wp.dec_tap_lvl_start[logR - 1]; ti < wp.dec_tap_lvl_start[logR]; ti++) {
        const auto& tp = wp.dec_taps[ti];
        __m256i v = (tp.idx < half) ? _mm256_andnot_si256(ad, src[tp.idx]) : _mm256_and_si256(ad, src[tp.idx - half]);
        _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp), v);
    }

    const RFWritePort::DecTap* dt = wp.dec_taps.data();
    int ti = wp.dec_tap_lvl_start[logR];
    const int te = wp.dec_tap_lvl_start[logR + 1];

    for (int r = 0; r < half; r++) {
        __m256i sp = _mm256_and_si256(src[r], we_na);
        if (ti < te && dt[ti].idx == r) {
            _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[dt[ti].is_ff_nxt] + dt[ti].out_disp), sp);
            ti++;
        }
        if (!_mm256_testz_si256(sp, sp)) {
            act_r_flat[act_tot] = (uint16_t)r;
            act_sel[act_tot] = sp;
            act_tot++;
        }
    }
    for (int r = 0; r < half; r++) {
        __m256i sp = _mm256_and_si256(src[r], we_a);
        int rr = r + half;
        if (ti < te && dt[ti].idx == rr) {
            _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[dt[ti].is_ff_nxt] + dt[ti].out_disp), sp);
            ti++;
        }
        if (!_mm256_testz_si256(sp, sp)) {
            act_r_flat[act_tot] = (uint16_t)rr;
            act_sel[act_tot] = sp;
            act_tot++;
        }
    }
}

__attribute__((always_inline)) static inline __m256i dot8_m3(
    __m256i m0, __m256i m1, __m256i m2, __m256i m3,
    __m256i m4, __m256i m5, __m256i m6, __m256i m7,
    const __m256i* ptr) {
    __m256i a0 = _mm256_or_si256(_mm256_and_si256(m0, ptr[0]), _mm256_and_si256(m4, ptr[4]));
    __m256i a1 = _mm256_or_si256(_mm256_and_si256(m1, ptr[1]), _mm256_and_si256(m5, ptr[5]));
    a0 = _mm256_or_si256(a0, _mm256_or_si256(_mm256_and_si256(m2, ptr[2]), _mm256_and_si256(m6, ptr[6])));
    a1 = _mm256_or_si256(a1, _mm256_or_si256(_mm256_and_si256(m3, ptr[3]), _mm256_and_si256(m7, ptr[7])));
    return _mm256_or_si256(a0, a1);
}

static inline __m256i eval_k_m3(int k,
    __m256i m0, __m256i m1, __m256i m2, __m256i m3,
    __m256i m4, __m256i m5, __m256i m6, __m256i m7,
    const __m256i* s_vec, const __m256i* ptr) {
    if (k == 3) return dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, ptr);
    if (k == 4) {
        __m256i lo = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, ptr);
        __m256i hi = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, ptr + 8);
        return _mm256_or_si256(_mm256_andnot_si256(s_vec[3], lo), _mm256_and_si256(s_vec[3], hi));
    }
    if (k == 5) {
        __m256i q0 = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, ptr);
        __m256i q1 = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, ptr + 8);
        __m256i q2 = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, ptr + 16);
        __m256i q3 = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, ptr + 24);
        __m256i lo = _mm256_or_si256(_mm256_andnot_si256(s_vec[3], q0), _mm256_and_si256(s_vec[3], q1));
        __m256i hi = _mm256_or_si256(_mm256_andnot_si256(s_vec[3], q2), _mm256_and_si256(s_vec[3], q3));
        return _mm256_or_si256(_mm256_andnot_si256(s_vec[4], lo), _mm256_and_si256(s_vec[4], hi));
    }
    __m256i lo = eval_k_m3(k - 1, m0, m1, m2, m3, m4, m5, m6, m7, s_vec, ptr);
    __m256i hi = eval_k_m3(k - 1, m0, m1, m2, m3, m4, m5, m6, m7, s_vec, ptr + (1 << (k - 1)));
    return _mm256_or_si256(_mm256_andnot_si256(s_vec[k - 1], lo), _mm256_and_si256(s_vec[k - 1], hi));
}

template <int W_BITS>
static void exec_rf_read_s0(const RegFileInfo& rf, uint8_t* state, const uint8_t* ff_cur, uint8_t* ff_nxt,
                            const void* reg_word_ptr, __m256i* sel_buf, uint8_t* waddr_buf, __m256i* we_buf,
                            uint32_t* root_c_buf, int root_stride, uint32_t* wg_c_buf, int wg_stride) {
    const uint8_t* in_bases[2] = { state, ff_cur };
    uint8_t* out_bases[2] = { state, ff_nxt };
    const __m256i* rf_ff = reinterpret_cast<const __m256i*>(ff_cur);
    const int R = rf.R, logR = rf.logR, P = rf.P, rf_stride = rf.rf_stride;
    const int num_rp = (int)rf.read_ports.size();
    const __m256i all1 = _mm256_set1_epi64x(-1LL);

    // 1. Only run write decoders needed by Stage 1! (All others run fused inside RF_WRITE!)
    if (rf.any_dec_in_s0) {
        __m256i dec_lvl[2][512];
        for (int p = 0; p < P; p++) {
            if (!rf.write_ports[p].dec_in_s0) continue;
            compute_write_port_dec_s0(rf.write_ports[p], R, logR, in_bases, out_bases,
                                      sel_buf + (size_t)p * R, waddr_buf + (size_t)p * 256, we_buf[p], dec_lvl);
        }
    }

    // 2. Pack all read-port addresses CHUNK-MAJOR [8][num_rp][32] (only 2KB per chunk in L1d!)
    alignas(32) uint8_t raddr_c_all[8][128][32];
    std::vector<uint8_t> raddr_dyn;
    const size_t ra_chunk_stride = (size_t)num_rp * 32;
    uint8_t* raddr_c_base = (num_rp <= 128) ? &raddr_c_all[0][0][0]
                                            : (raddr_dyn.resize(8 * ra_chunk_stride), raddr_dyn.data());

    for (int pi = 0; pi < num_rp; pi++) {
        const auto& rp = rf.read_ports[pi];
        __m256i s_vec[8];
        for (int d = 0; d < logR; d++) s_vec[d] = load_in_vec(in_bases, rp.sel_ref[d]);
        for (int d = logR; d < 8; d++) s_vec[d] = _mm256_setzero_si256();
        if (rp.any_root_active || !rp.word_groups.empty()) {
            pack8_vecs_to_u8_chunked(s_vec, raddr_c_base + (size_t)pi * 32, ra_chunk_stride);
        }
        if (rp.max_s0_k >= 2) {
            __m256i s0 = s_vec[0], s1 = s_vec[1], ns0 = _mm256_xor_si256(s0, all1);
            __m256i m2_0 = _mm256_andnot_si256(s1, ns0), m2_1 = _mm256_andnot_si256(s1, s0);
            __m256i m2_2 = _mm256_and_si256(s1, ns0),    m2_3 = _mm256_and_si256(s1, s0);
            for (const auto& tp : rp.s0_taps_k[2]) {
                const __m256i* ptr = rf_ff + (size_t)tp.bit * rf_stride + tp.base_r;
                __m256i a = _mm256_or_si256(_mm256_and_si256(m2_0, ptr[0]), _mm256_and_si256(m2_1, ptr[1]));
                __m256i b = _mm256_or_si256(_mm256_and_si256(m2_2, ptr[2]), _mm256_and_si256(m2_3, ptr[3]));
                _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp), _mm256_or_si256(a, b));
            }
            if (rp.max_s0_k >= 3) {
                __m256i s2 = s_vec[2];
                __m256i m0 = _mm256_andnot_si256(s2, m2_0), m1 = _mm256_andnot_si256(s2, m2_1);
                __m256i m2 = _mm256_andnot_si256(s2, m2_2), m3 = _mm256_andnot_si256(s2, m2_3);
                __m256i m4 = _mm256_and_si256(s2, m2_0),    m5 = _mm256_and_si256(s2, m2_1);
                __m256i m6 = _mm256_and_si256(s2, m2_2),    m7 = _mm256_and_si256(s2, m2_3);
                for (int k = 3; k <= rp.max_s0_k; k++) {
                    for (const auto& tp : rp.s0_taps_k[k]) {
                        const __m256i* ptr = rf_ff + (size_t)tp.bit * rf_stride + tp.base_r;
                        __m256i v = eval_k_m3(k, m0, m1, m2, m3, m4, m5, m6, m7, s_vec, ptr);
                        _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp), v);
                    }
                }
            }
        }
    }

    // 3. c-outer L1d-hot 16KB rw_c slice pass for ALL 64 roots (2KB raddr_c + 16KB rw_c = 18KB in L1d!)
    const int total_wg = (int)rf.flat_wg_dst.size();
    for (int c = 0; c < 8; c++) {
        uint32_t* rc_out = root_c_buf + (size_t)c * root_stride;
        uint32_t* wg_out = wg_c_buf + (size_t)c * wg_stride;
        const uint8_t* ra_c = raddr_c_base + (size_t)c * ra_chunk_stride;
        if constexpr (W_BITS == 16) {
            const uint16_t* rw_c = reinterpret_cast<const uint16_t*>(reg_word_ptr) + ((size_t)(c * 32) << logR);
            alignas(32) uint16_t tmp32[32];
            for (int pi = 0; pi < num_rp; pi++) {
                const auto& rp = rf.read_ports[pi];
                const uint8_t* ra = ra_c + (size_t)pi * 32;
                if (rp.any_root_active) {
                    #define G16(idx, j) tmp32[idx] = rw_c[((j) << logR) | ra[j]]
                    G16(0,0); G16(1,1); G16(2,2); G16(3,3); G16(4,4); G16(5,5); G16(6,6); G16(7,7);
                    G16(8,16); G16(9,17); G16(10,18); G16(11,19); G16(12,20); G16(13,21); G16(14,22); G16(15,23);
                    G16(16,8); G16(17,9); G16(18,10); G16(19,11); G16(20,12); G16(21,13); G16(22,14); G16(23,15);
                    G16(24,24); G16(25,25); G16(26,26); G16(27,27); G16(28,28); G16(29,29); G16(30,30); G16(31,31);
                    #undef G16
                    unpack_u16_chunk32_fast(tmp32, rc_out + pi * 16);
                }
                for (const auto& wg : rp.word_groups) {
                    uint8_t mk = (uint8_t)((1u << wg.k) - 1u);
                    uint16_t br = wg.base_r;
                    for (int j = 0; j < 32; j += 4) {
                        tmp32[j]     = rw_c[(j << logR) | br | (ra[j] & mk)];
                        tmp32[j + 1] = rw_c[((j + 1) << logR) | br | (ra[j + 1] & mk)];
                        tmp32[j + 2] = rw_c[((j + 2) << logR) | br | (ra[j + 2] & mk)];
                        tmp32[j + 3] = rw_c[((j + 3) << logR) | br | (ra[j + 3] & mk)];
                    }
                    for (int ti = wg.tap_start; ti < wg.tap_end; ti++) {
                        const auto& wt = rp.word_taps[ti];
                        wg_out[wt.flat_idx] = extract_bit_u16_32(tmp32, wt.bit);
                    }
                }
            }
        } else if constexpr (W_BITS == 32) {
            const uint32_t* rw_c = reinterpret_cast<const uint32_t*>(reg_word_ptr) + ((size_t)(c * 32) << logR);
            alignas(32) uint32_t tmp32[32];
            for (int pi = 0; pi < num_rp; pi++) {
                const auto& rp = rf.read_ports[pi];
                const uint8_t* ra = ra_c + (size_t)pi * 32;
                if (rp.any_root_active) {
                    #define G32(idx, j) tmp32[idx] = rw_c[((j) << logR) | ra[j]]
                    G32(0,0); G32(1,1); G32(2,2); G32(3,3); G32(4,16); G32(5,17); G32(6,18); G32(7,19);
                    G32(8,4); G32(9,5); G32(10,6); G32(11,7); G32(12,20); G32(13,21); G32(14,22); G32(15,23);
                    G32(16,8); G32(17,9); G32(18,10); G32(19,11); G32(20,24); G32(21,25); G32(22,26); G32(23,27);
                    G32(24,12); G32(25,13); G32(26,14); G32(27,15); G32(28,28); G32(29,29); G32(30,30); G32(31,31);
                    #undef G32
                    __m256i x0 = _mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32));
                    __m256i x1 = _mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32 + 8));
                    __m256i x2 = _mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32 + 16));
                    __m256i x3 = _mm256_load_si256(reinterpret_cast<const __m256i*>(tmp32 + 24));
                    unpack_u32_chunk32_col_fast(x0, x1, x2, x3, rc_out + pi * 32);
                }
                for (const auto& wg : rp.word_groups) {
                    uint8_t mk = (uint8_t)((1u << wg.k) - 1u);
                    uint16_t br = wg.base_r;
                    for (int j = 0; j < 32; j += 4) {
                        tmp32[j]     = rw_c[(j << logR) | br | (ra[j] & mk)];
                        tmp32[j + 1] = rw_c[((j + 1) << logR) | br | (ra[j + 1] & mk)];
                        tmp32[j + 2] = rw_c[((j + 2) << logR) | br | (ra[j + 2] & mk)];
                        tmp32[j + 3] = rw_c[((j + 3) << logR) | br | (ra[j + 3] & mk)];
                    }
                    for (int ti = wg.tap_start; ti < wg.tap_end; ti++) {
                        const auto& wt = rp.word_taps[ti];
                        wg_out[wt.flat_idx] = extract_bit_u32_32(tmp32, wt.bit);
                    }
                }
            }
        } else {
            const uint64_t* rw_c = reinterpret_cast<const uint64_t*>(reg_word_ptr) + ((size_t)(c * 32) << logR);
            alignas(32) uint64_t tmp32[32];
            for (int pi = 0; pi < num_rp; pi++) {
                const auto& rp = rf.read_ports[pi];
                const uint8_t* ra = ra_c + (size_t)pi * 32;
                if (rp.any_root_active) {
                    #define G64(idx, j) tmp32[idx] = rw_c[((j) << logR) | ra[j]]
                    G64(0,0); G64(1,1); G64(2,16); G64(3,17); G64(4,2); G64(5,3); G64(6,18); G64(7,19);
                    G64(8,4); G64(9,5); G64(10,20); G64(11,21); G64(12,6); G64(13,7); G64(14,22); G64(15,23);
                    G64(16,8); G64(17,9); G64(18,24); G64(19,25); G64(20,10); G64(21,11); G64(22,26); G64(23,27);
                    G64(24,12); G64(25,13); G64(26,28); G64(27,29); G64(28,14); G64(29,15); G64(30,30); G64(31,31);
                    #undef G64
                    unpack_u64_chunk32_fast(tmp32, rc_out + pi * 64);
                }
                for (const auto& wg : rp.word_groups) {
                    uint8_t mk = (uint8_t)((1u << wg.k) - 1u);
                    uint16_t br = wg.base_r;
                    for (int j = 0; j < 32; j += 4) {
                        tmp32[j]     = rw_c[(j << logR) | br | (ra[j] & mk)];
                        tmp32[j + 1] = rw_c[((j + 1) << logR) | br | (ra[j + 1] & mk)];
                        tmp32[j + 2] = rw_c[((j + 2) << logR) | br | (ra[j + 2] & mk)];
                        tmp32[j + 3] = rw_c[((j + 3) << logR) | br | (ra[j + 3] & mk)];
                    }
                    for (int ti = wg.tap_start; ti < wg.tap_end; ti++) {
                        const auto& wt = rp.word_taps[ti];
                        wg_out[wt.flat_idx] = extract_bit_u64_32(tmp32, wt.bit);
                    }
                }
            }
        }
    }

    // 4. 8x8 AVX2 transpose & full 32B aligned stores for all roots and word_groups!
    for (int pi = 0; pi < num_rp; pi++) {
        const auto& rp = rf.read_ports[pi];
        if (!rp.any_root_active) continue;
        const uint32_t* base_p = root_c_buf + pi * W_BITS;
        for (int b0 = 0; b0 < W_BITS; b0 += 8) {
            __m256i r[8];
            for (int c = 0; c < 8; c++) {
                r[c] = _mm256_load_si256(reinterpret_cast<const __m256i*>(base_p + (size_t)c * root_stride + b0));
            }
            transpose_8x8_u32(r);
            for (int u = 0; u < 8; u++) {
                if (rp.root_active[b0 + u]) {
                    _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[rp.root_is_ff[b0 + u]] + rp.root_disp[b0 + u]), r[u]);
                }
            }
        }
    }
    if (total_wg > 0) {
        const RegFileInfo::WGDst* dsts = rf.flat_wg_dst.data();
        for (int idx = 0; idx < total_wg; idx += 8) {
            __m256i r[8];
            for (int c = 0; c < 8; c++) {
                r[c] = _mm256_load_si256(reinterpret_cast<const __m256i*>(wg_c_buf + (size_t)c * wg_stride + idx));
            }
            transpose_8x8_u32(r);
            int lim = std::min(8, total_wg - idx);
            for (int u = 0; u < lim; u++) {
                const auto& d = dsts[idx + u];
                _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[d.is_ff_nxt] + d.out_disp), r[u]);
            }
        }
    }
}

// Stage-2-pre: bit-blocked (<=16KB L1d-hot slice) k=2..7 internal rmux taps with m2[0..3] and m3[0..7] pinned in YMM!
static void exec_rf_read_s2(const RegFileInfo& rf, uint8_t* state, const uint8_t* ff_cur, uint8_t* ff_nxt) {
    const uint8_t* in_bases[2] = { state, ff_cur };
    uint8_t* out_bases[2] = { state, ff_nxt };
    const __m256i* rf_ff = reinterpret_cast<const __m256i*>(ff_cur);
    const int rf_stride = rf.rf_stride;
    const int num_rp = (int)rf.read_ports.size();
    const int nblks = rf.s2_nblks;
    const __m256i all1 = _mm256_set1_epi64x(-1LL);

    for (int blk = 0; blk < nblks; blk++) {
        const RegFileInfo::S2PortBlk* row = &rf.s2_pbs[(size_t)blk * num_rp];
        for (int pi = 0; pi < num_rp; pi++) {
            const auto& pb = row[pi];
            if (pb.max_k < 2) continue;
            const auto& rp = rf.read_ports[pi];
            __m256i s0 = load_in_vec(in_bases, rp.sel_ref[0]);
            __m256i s1 = load_in_vec(in_bases, rp.sel_ref[1]);
            __m256i ns0 = _mm256_xor_si256(s0, all1);
            __m256i m2_0 = _mm256_andnot_si256(s1, ns0);
            __m256i m2_1 = _mm256_andnot_si256(s1, s0);
            __m256i m2_2 = _mm256_and_si256(s1, ns0);
            __m256i m2_3 = _mm256_and_si256(s1, s0);

            for (const auto& tp : pb.k2) {
                const __m256i* ptr = rf_ff + (size_t)tp.bit * rf_stride + tp.base_r;
                __m256i a = _mm256_or_si256(_mm256_and_si256(m2_0, ptr[0]), _mm256_and_si256(m2_1, ptr[1]));
                __m256i c = _mm256_or_si256(_mm256_and_si256(m2_2, ptr[2]), _mm256_and_si256(m2_3, ptr[3]));
                _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp), _mm256_or_si256(a, c));
            }

            if (pb.max_k >= 3) {
                __m256i s2 = load_in_vec(in_bases, rp.sel_ref[2]);
                __m256i m0 = _mm256_andnot_si256(s2, m2_0), m1 = _mm256_andnot_si256(s2, m2_1);
                __m256i m2 = _mm256_andnot_si256(s2, m2_2), m3 = _mm256_andnot_si256(s2, m2_3);
                __m256i m4 = _mm256_and_si256(s2, m2_0),    m5 = _mm256_and_si256(s2, m2_1);
                __m256i m6 = _mm256_and_si256(s2, m2_2),    m7 = _mm256_and_si256(s2, m2_3);

                for (const auto& tp : pb.k3) {
                    const __m256i* ptr = rf_ff + (size_t)tp.bit * rf_stride + tp.base_r;
                    _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp),
                                       dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, ptr));
                }
                if (pb.max_k >= 4) {
                    __m256i s3 = load_in_vec(in_bases, rp.sel_ref[3]);
                    for (const auto& tp : pb.k4) {
                        const __m256i* ptr = rf_ff + (size_t)tp.bit * rf_stride + tp.base_r;
                        __m256i lo = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, ptr);
                        __m256i hi = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, ptr + 8);
                        _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp),
                                           _mm256_or_si256(_mm256_andnot_si256(s3, lo), _mm256_and_si256(s3, hi)));
                    }
                    if (pb.max_k >= 5) {
                        __m256i s4 = load_in_vec(in_bases, rp.sel_ref[4]);
                        auto eval32 = [&](const __m256i* p32) -> __m256i {
                            __m256i t0 = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, p32);
                            __m256i t1 = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, p32 + 8);
                            __m256i lo = _mm256_or_si256(_mm256_andnot_si256(s3, t0), _mm256_and_si256(s3, t1));
                            __m256i t2 = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, p32 + 16);
                            __m256i t3 = dot8_m3(m0, m1, m2, m3, m4, m5, m6, m7, p32 + 24);
                            __m256i hi = _mm256_or_si256(_mm256_andnot_si256(s3, t2), _mm256_and_si256(s3, t3));
                            return _mm256_or_si256(_mm256_andnot_si256(s4, lo), _mm256_and_si256(s4, hi));
                        };
                        for (const auto& tp : pb.k5) {
                            const __m256i* ptr = rf_ff + (size_t)tp.bit * rf_stride + tp.base_r;
                            _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp), eval32(ptr));
                        }
                        if (pb.max_k >= 6) {
                            __m256i s5 = load_in_vec(in_bases, rp.sel_ref[5]);
                            for (const auto& tp : pb.k6) {
                                const __m256i* ptr = rf_ff + (size_t)tp.bit * rf_stride + tp.base_r;
                                __m256i lo = eval32(ptr);
                                __m256i hi = eval32(ptr + 32);
                                _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp),
                                                   _mm256_or_si256(_mm256_andnot_si256(s5, lo), _mm256_and_si256(s5, hi)));
                            }
                            if (pb.max_k >= 7) {
                                __m256i s6 = load_in_vec(in_bases, rp.sel_ref[6]);
                                for (const auto& tp : pb.k7) {
                                    const __m256i* ptr = rf_ff + (size_t)tp.bit * rf_stride + tp.base_r;
                                    __m256i lo = _mm256_or_si256(_mm256_andnot_si256(s5, eval32(ptr)), _mm256_and_si256(s5, eval32(ptr + 32)));
                                    __m256i hi = _mm256_or_si256(_mm256_andnot_si256(s5, eval32(ptr + 64)), _mm256_and_si256(s5, eval32(ptr + 96)));
                                    _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[tp.is_ff_nxt] + tp.out_disp),
                                                       _mm256_or_si256(_mm256_andnot_si256(s6, lo), _mm256_and_si256(s6, hi)));
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

template <int W_BITS>
static void exec_rf_write(const RegFileInfo& rf, uint8_t* state, const uint8_t* ff_cur, uint8_t* ff_nxt,
                          void* reg_word_ptr, __m256i* sel_buf, __m256i* act_sel, uint8_t* waddr_buf, __m256i* we_buf) {
    const uint8_t* in_bases[2] = { state, ff_cur };
    uint8_t* out_bases[2] = { state, ff_nxt };
    const __m256i* rf_cur = reinterpret_cast<const __m256i*>(ff_cur);
    __m256i* rf_nxt = reinterpret_cast<__m256i*>(ff_nxt);
    const int R = rf.R, logR = rf.logR, P = rf.P, rf_stride = rf.rf_stride;

    // 1. Per write port (p = P-1..0): fused decode + direct compaction + reg_word scatter!
    alignas(32) __m256i dec_lvl[2][256];
    alignas(32) __m256i wdata_p[W_BITS];
    alignas(32) uint8_t byte_planes[W_BITS / 8][256];

    uint16_t act_r_flat[32 * 512 + 4];
    int32_t act_s[32], act_e[32];
    int32_t act_tot = 0;
    uint16_t stamp_r[256] = {};
    int32_t r_pos[256];
    uint16_t cur_stamp = 0;

    for (int p = P - 1; p >= 0; p--) {
        const auto& wp = rf.write_ports[p];
        uint8_t* wa = waddr_buf + (size_t)p * 256;
        act_s[p] = act_tot;

        if (!wp.dec_in_s0 && wp.dec_taps.empty() && R <= 256) {
            __m256i we = load_in_vec(in_bases, wp.we_ref);
            we_buf[p] = we;
            alignas(32) uint64_t we_u64[4];
            _mm256_store_si256(reinterpret_cast<__m256i*>(we_u64), we);
            int pop = __builtin_popcountll(we_u64[0]) + __builtin_popcountll(we_u64[1])
                    + __builtin_popcountll(we_u64[2]) + __builtin_popcountll(we_u64[3]);
            if (pop == 0) {
                act_e[p] = act_tot;
                continue;
            }
            if (R >= 128 && pop <= 48) {
                __m256i addr_v[8];
                for (int d = 0; d < logR; d++) addr_v[d] = load_in_vec(in_bases, wp.addr_ref[d]);
                for (int d = logR; d < 8; d++) addr_v[d] = _mm256_setzero_si256();
                pack8_vecs_to_u8(addr_v, wa);

                for (int b = 0; b < W_BITS; b++) wdata_p[b] = load_in_vec(in_bases, wp.wdata_ref[b]);
                for (int g8 = 0; g8 < W_BITS / 8; g8++) pack8_vecs_to_u8(&wdata_p[g8 * 8], byte_planes[g8]);

                cur_stamp++;
                for (int q = 0; q < 4; q++) {
                    uint64_t mask = we_u64[q];
                    int mb = q << 6;
                    while (mask) {
                        int bit = __builtin_ctzll(mask); mask &= mask - 1;
                        int m = mb | bit;
                        uint8_t r = wa[m];
                        if constexpr (W_BITS == 16) {
                            reinterpret_cast<uint16_t*>(reg_word_ptr)[(m << logR) | r] =
                                (uint16_t)byte_planes[0][m] | ((uint16_t)byte_planes[1][m] << 8);
                        } else if constexpr (W_BITS == 32) {
                            reinterpret_cast<uint32_t*>(reg_word_ptr)[(m << logR) | r] =
                                (uint32_t)byte_planes[0][m] | ((uint32_t)byte_planes[1][m] << 8)
                                | ((uint32_t)byte_planes[2][m] << 16) | ((uint32_t)byte_planes[3][m] << 24);
                        } else {
                            reinterpret_cast<uint64_t*>(reg_word_ptr)[(m << logR) | r] =
                                (uint64_t)byte_planes[0][m] | ((uint64_t)byte_planes[1][m] << 8)
                                | ((uint64_t)byte_planes[2][m] << 16) | ((uint64_t)byte_planes[3][m] << 24)
                                | ((uint64_t)byte_planes[4][m] << 32) | ((uint64_t)byte_planes[5][m] << 40)
                                | ((uint64_t)byte_planes[6][m] << 48) | ((uint64_t)byte_planes[7][m] << 56);
                        }
                        int32_t pos;
                        if (stamp_r[r] != cur_stamp) {
                            stamp_r[r] = cur_stamp;
                            pos = act_tot++;
                            r_pos[r] = pos;
                            act_r_flat[pos] = r;
                            _mm256_store_si256(&act_sel[pos], _mm256_setzero_si256());
                        } else {
                            pos = r_pos[r];
                        }
                        reinterpret_cast<uint64_t*>(&act_sel[pos])[q] |= (1ULL << bit);
                    }
                }
                act_e[p] = act_tot;
                continue;
            }
        }

        if (!wp.dec_in_s0) {
            compute_write_port_dec_compact(wp, R, logR, in_bases, out_bases, wa, we_buf[p], dec_lvl,
                                           act_r_flat, act_sel, act_tot);
        } else {
            const __m256i* sel_p = sel_buf + (size_t)p * R;
            for (int r = 0; r < R; r++) {
                __m256i sp = sel_p[r];
                if (!_mm256_testz_si256(sp, sp)) {
                    act_r_flat[act_tot] = (uint16_t)r;
                    act_sel[act_tot] = sp;
                    act_tot++;
                }
            }
        }
        act_e[p] = act_tot;

        for (int b = 0; b < W_BITS; b++) wdata_p[b] = load_in_vec(in_bases, wp.wdata_ref[b]);
        for (int g8 = 0; g8 < W_BITS / 8; g8++) pack8_vecs_to_u8(&wdata_p[g8 * 8], byte_planes[g8]);

        alignas(32) uint64_t we_u64[4];
        _mm256_store_si256(reinterpret_cast<__m256i*>(we_u64), we_buf[p]);

        if constexpr (W_BITS == 16) {
            uint16_t* rw = reinterpret_cast<uint16_t*>(reg_word_ptr);
            for (int q = 0; q < 4; q++) {
                uint64_t mask = we_u64[q];
                while (mask) {
                    int bit = __builtin_ctzll(mask); mask &= mask - 1;
                    int m = (q << 6) | bit;
                    rw[(m << logR) | wa[m]] = (uint16_t)byte_planes[0][m] | ((uint16_t)byte_planes[1][m] << 8);
                }
            }
        } else if constexpr (W_BITS == 32) {
            uint32_t* rw = reinterpret_cast<uint32_t*>(reg_word_ptr);
            for (int q = 0; q < 4; q++) {
                uint64_t mask = we_u64[q];
                while (mask) {
                    int bit = __builtin_ctzll(mask); mask &= mask - 1;
                    int m = (q << 6) | bit;
                    rw[(m << logR) | wa[m]] = (uint32_t)byte_planes[0][m]
                                            | ((uint32_t)byte_planes[1][m] << 8)
                                            | ((uint32_t)byte_planes[2][m] << 16)
                                            | ((uint32_t)byte_planes[3][m] << 24);
                }
            }
        } else {
            uint64_t* rw = reinterpret_cast<uint64_t*>(reg_word_ptr);
            for (int q = 0; q < 4; q++) {
                uint64_t mask = we_u64[q];
                while (mask) {
                    int bit = __builtin_ctzll(mask); mask &= mask - 1;
                    int m = (q << 6) | bit;
                    rw[(m << logR) | wa[m]] = (uint64_t)byte_planes[0][m]
                                            | ((uint64_t)byte_planes[1][m] << 8)
                                            | ((uint64_t)byte_planes[2][m] << 16)
                                            | ((uint64_t)byte_planes[3][m] << 24)
                                            | ((uint64_t)byte_planes[4][m] << 32)
                                            | ((uint64_t)byte_planes[5][m] << 40)
                                            | ((uint64_t)byte_planes[6][m] << 48)
                                            | ((uint64_t)byte_planes[7][m] << 56);
                }
            }
        }
    }

    // 2. BBLK-bit-blocked zero-copy in-place L1d update directly on rf_nxt!
    //    Copies rf_cur -> rf_nxt ONCE (half memcpy traffic), amortizes act_sel loads by BBLK!
    const RegFileInfo::WMTap* wtaps = rf.wmux_taps.data();
    const int32_t* wts = rf.wmux_tap_start.data();

    if constexpr (W_BITS == 16) {
        for (int b = 0; b < 16; b += 2) {
            __m256i* nxt0 = rf_nxt + (size_t)b * rf_stride;
            __m256i* nxt1 = rf_nxt + (size_t)(b + 1) * rf_stride;
            std::memcpy(nxt0, rf_cur + (size_t)b * rf_stride, (size_t)R * 32);
            std::memcpy(nxt1, rf_cur + (size_t)(b + 1) * rf_stride, (size_t)R * 32);
            for (int p = P - 1; p >= 0; p--) {
                int s = act_s[p], e = act_e[p];
                if (s < e) {
                    const auto& wdr = rf.write_ports[p].wdata_ref;
                    __m256i wd0 = load_in_vec(in_bases, wdr[b]);
                    __m256i wd1 = load_in_vec(in_bases, wdr[b + 1]);
                    for (int k = s; k < e; k++) {
                        int r = act_r_flat[k];
                        __m256i sp = act_sel[k];
                        nxt0[r] = _mm256_or_si256(_mm256_andnot_si256(sp, nxt0[r]), _mm256_and_si256(sp, wd0));
                        nxt1[r] = _mm256_or_si256(_mm256_andnot_si256(sp, nxt1[r]), _mm256_and_si256(sp, wd1));
                    }
                }
                int bp0 = b * P + p;
                for (int ti = wts[bp0]; ti < wts[bp0 + 1]; ti++)
                    _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[wtaps[ti].is_ff_nxt] + wtaps[ti].out_disp), nxt0[wtaps[ti].r]);
                int bp1 = (b + 1) * P + p;
                for (int ti = wts[bp1]; ti < wts[bp1 + 1]; ti++)
                    _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[wtaps[ti].is_ff_nxt] + wtaps[ti].out_disp), nxt1[wtaps[ti].r]);
            }
        }
    } else {
        for (int b = 0; b < W_BITS; b += 4) {
            __m256i* nxt0 = rf_nxt + (size_t)b * rf_stride;
            __m256i* nxt1 = rf_nxt + (size_t)(b + 1) * rf_stride;
            __m256i* nxt2 = rf_nxt + (size_t)(b + 2) * rf_stride;
            __m256i* nxt3 = rf_nxt + (size_t)(b + 3) * rf_stride;
            std::memcpy(nxt0, rf_cur + (size_t)b * rf_stride, (size_t)R * 32);
            std::memcpy(nxt1, rf_cur + (size_t)(b + 1) * rf_stride, (size_t)R * 32);
            std::memcpy(nxt2, rf_cur + (size_t)(b + 2) * rf_stride, (size_t)R * 32);
            std::memcpy(nxt3, rf_cur + (size_t)(b + 3) * rf_stride, (size_t)R * 32);
            for (int p = P - 1; p >= 0; p--) {
                int s = act_s[p], e = act_e[p];
                if (s < e) {
                    const auto& wdr = rf.write_ports[p].wdata_ref;
                    __m256i wd0 = load_in_vec(in_bases, wdr[b]);
                    __m256i wd1 = load_in_vec(in_bases, wdr[b + 1]);
                    __m256i wd2 = load_in_vec(in_bases, wdr[b + 2]);
                    __m256i wd3 = load_in_vec(in_bases, wdr[b + 3]);
                    for (int k = s; k < e; k++) {
                        int r = act_r_flat[k];
                        __m256i sp = act_sel[k];
                        nxt0[r] = _mm256_or_si256(_mm256_andnot_si256(sp, nxt0[r]), _mm256_and_si256(sp, wd0));
                        nxt1[r] = _mm256_or_si256(_mm256_andnot_si256(sp, nxt1[r]), _mm256_and_si256(sp, wd1));
                        nxt2[r] = _mm256_or_si256(_mm256_andnot_si256(sp, nxt2[r]), _mm256_and_si256(sp, wd2));
                        nxt3[r] = _mm256_or_si256(_mm256_andnot_si256(sp, nxt3[r]), _mm256_and_si256(sp, wd3));
                    }
                }
                int bp0 = b * P + p;
                for (int ti = wts[bp0]; ti < wts[bp0 + 1]; ti++)
                    _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[wtaps[ti].is_ff_nxt] + wtaps[ti].out_disp), nxt0[wtaps[ti].r]);
                int bp1 = (b + 1) * P + p;
                for (int ti = wts[bp1]; ti < wts[bp1 + 1]; ti++)
                    _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[wtaps[ti].is_ff_nxt] + wtaps[ti].out_disp), nxt1[wtaps[ti].r]);
                int bp2 = (b + 2) * P + p;
                for (int ti = wts[bp2]; ti < wts[bp2 + 1]; ti++)
                    _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[wtaps[ti].is_ff_nxt] + wtaps[ti].out_disp), nxt2[wtaps[ti].r]);
                int bp3 = (b + 3) * P + p;
                for (int ti = wts[bp3]; ti < wts[bp3 + 1]; ti++)
                    _mm256_store_si256(reinterpret_cast<__m256i*>(out_bases[wtaps[ti].is_ff_nxt] + wtaps[ti].out_disp), nxt3[wtaps[ti].r]);
            }
        }
    }
}

// ============================================================================
// Simplified Staged DAG representation (supports both pure scalar & hybrid macros!)
// Node IDs:
//   0                       : const 0
//   1 .. I                  : PI 0 .. I-1
//   I+1 .. I+F              : FF 0 .. F-1
//   I+F+1 .. I+F+num_mouts  : Macro outputs 0 .. num_mouts-1
//   first_gate_node ..      : Scalar gates (op: 0=AND, 1=XOR, 2=MUX, 3=OR)
// ============================================================================
struct SimpGate {
    uint8_t op;
    uint32_t l0, l1, l2;
};

struct FastGateCache {
    static constexpr uint32_t SETS = 1u << 16;
    static constexpr uint32_t MASK = SETS - 1u;
    uint32_t tab[SETS * 2];

    void init() { std::memset(tab, 0, sizeof(tab)); }

    static inline uint64_t mix_key(uint8_t op, uint32_t a, uint32_t b, uint32_t c) {
        uint64_t h = ((uint64_t)a << 32) | b;
        h ^= ((uint64_t)c * 0xBF58476D1CE4E5B9ULL) ^ ((uint64_t)op * 0x94D049BB133111EBULL);
        h *= 0x9E3779B97F4A7C15ULL;
        h ^= h >> 32;
        return h;
    }

    inline uint32_t find_or_insert(const std::vector<SimpGate>& raw_gates,
                                   uint8_t op, uint32_t a, uint32_t b, uint32_t c,
                                   uint32_t new_raw_idx) {
        uint64_t h = mix_key(op, a, b, c);
        uint32_t base = ((uint32_t)h & MASK) << 1;
        uint32_t tag = (uint32_t)((h >> 32) & 0x7FFu) << 21;
        uint32_t e0 = tab[base];
        if (e0 && (e0 & 0xFFE00000u) == tag) {
            uint32_t gi = (e0 & 0x1FFFFFu) - 1u;
            const SimpGate& g = raw_gates[gi];
            if (g.op == op && g.l0 == a && g.l1 == b && g.l2 == c) return gi;
        }
        uint32_t e1 = tab[base + 1];
        if (e1 && (e1 & 0xFFE00000u) == tag) {
            uint32_t gi = (e1 & 0x1FFFFFu) - 1u;
            const SimpGate& g = raw_gates[gi];
            if (g.op == op && g.l0 == a && g.l1 == b && g.l2 == c) return gi;
        }
        tab[base + 1] = e0;
        tab[base] = tag | (new_raw_idx + 1u);
        return 0xFFFFFFFFu;
    }
};

struct SimplifiedDAG {
    int I, F, O;
    int num_mouts = 0;
    int first_gate_node = 0;
    std::vector<SimpGate> gates;
    std::vector<uint32_t> d_lit;
    std::vector<uint32_t> o_lit;
    // Stage boundaries: stage s executes scalar gates [stage_g_start[s], stage_g_start[s+1]),
    // then executes macros stage_macros[s]!
    std::vector<int> stage_g_start;
    std::vector<std::vector<int>> stage_macros;
    std::vector<ArithMacro> macros;
    // Macro input literals (size = sum of 2*m.W or arbitrary range for RF), mapped to macro_in slots if needed
    std::vector<uint32_t> min_lits;
    std::vector<int> macro_inA_base;
    std::vector<int> macro_inB_base;
    std::vector<int> macro_in_start;
    std::vector<int> macro_in_end;
    std::vector<int> ff_phys;
    std::vector<uint8_t> ff_skip_store;
    std::vector<uint8_t> o_skip_store;
    std::vector<PureXorOut> pure_xor_outs;
    int total_ff_slots = 0;
};

static SimplifiedDAG build_simplified_dag(const Circuit& c, ArithExtractResult&& arith) {
    const int I = c.I, F = c.F, G = c.G, O = c.O;
    const int ff_base = 2 + I;
    const int g_base = 2 + I + F;
    const int N = g_base + G;

    const bool has_macros = arith.active && !arith.macros.empty();
    const int num_macros = has_macros ? (int)arith.macros.size() : 0;

    std::vector<PureXorOut> pure_xor_outs;
    std::vector<uint8_t> o_is_px;
    extract_pure_xor_outs(c, pure_xor_outs, o_is_px);

    // 1 & 2. When has_macros: Contracted sequential COI + dense-ID CSR + DFS1 (1 macro/stage).
    //        If cycle detected or !has_macros: skip COI/CSR completely and use single-pass fused Post-Order DFS!
    std::vector<uint8_t> seq_vis(N, 0);
    bool use_macros = has_macros;
    std::vector<std::vector<int>> stage_scalar_orig;
    std::vector<std::vector<int>> stage_macros;

    if (has_macros) {
        std::vector<uint8_t> macro_vis(num_macros, 0);
        std::vector<int> bfs;
        bfs.reserve(std::min(N, 131072));
        auto push_vis = [&](int x) { if (x >= 0 && !seq_vis[x]) { seq_vis[x] = 1; bfs.push_back(x); } };
        for (int j = 0; j < O; j++) if (!o_is_px[j]) push_vis(c.out[j]);
        for (const auto& px : pure_xor_outs) {
            for (int pi : px.pi_idx) push_vis(2 + pi);
            for (int f : px.ff_idx) push_vis(ff_base + f);
        }
        const int* in0_p = c.in0.data();
        const int* in1_p = c.in1.data();
        const int* in2_p = c.in2.data();
        const int* d_p = c.d.data();
        const int32_t* own_p = arith.gate_owner.data();
        for (size_t qi = 0; qi < bfs.size(); qi++) {
            int u = bfs[qi];
            if (u >= g_base) {
                int g = u - g_base;
                if (own_p[g] >= 0) {
                    int mid = own_p[g];
                    if (!macro_vis[mid]) {
                        macro_vis[mid] = 1;
                        for (int s : arith.macros[mid].inA_sig) push_vis(s);
                        for (int s : arith.macros[mid].inB_sig) push_vis(s);
                    }
                } else {
                    int a = in0_p[g], b = in1_p[g], k = in2_p[g];
                    if (a >= 0 && !seq_vis[a]) { seq_vis[a] = 1; bfs.push_back(a); }
                    if (b >= 0 && !seq_vis[b]) { seq_vis[b] = 1; bfs.push_back(b); }
                    if (k >= 0 && !seq_vis[k]) { seq_vis[k] = 1; bfs.push_back(k); }
                }
            } else if (u >= ff_base) {
                int x = d_p[u - ff_base];
                if (!seq_vis[x]) { seq_vis[x] = 1; bfs.push_back(x); }
            }
        }

        // Dense-ID CSR over ONLY active scalar gates + active macros (8x smaller & faster!)
        std::vector<int32_t> act_id;
        act_id.reserve(bfs.size() + num_macros);
        std::vector<int32_t> g_to_a(G, -1);
        std::vector<int32_t> m_to_a(num_macros, -1);
        for (int u : bfs) {
            if (u >= g_base) {
                int g = u - g_base;
                if (own_p[g] < 0) {
                    g_to_a[g] = (int32_t)act_id.size();
                    act_id.push_back(g);
                }
            }
        }
        const int num_act_g = (int)act_id.size();
        for (int mid = 0; mid < num_macros; mid++) {
            if (macro_vis[mid]) {
                m_to_a[mid] = (int32_t)act_id.size();
                act_id.push_back(G + mid);
            }
        }
        const int VA = (int)act_id.size();
        auto sig_to_a = [&](int s) -> int32_t {
            if (s < g_base) return -1;
            int g = s - g_base;
            int og = own_p[g];
            return (og >= 0) ? m_to_a[og] : g_to_a[g];
        };
        std::vector<int32_t> indeg(VA, 0), csr_off(VA + 1, 0);
        for (int ai = 0; ai < num_act_g; ai++) {
            int g = act_id[ai];
            int a = in0_p[g], b = in1_p[g], k = in2_p[g];
            if (a >= g_base) { int u = sig_to_a(a); if (u >= 0) { indeg[ai]++; csr_off[u + 1]++; } }
            if (b >= g_base) { int u = sig_to_a(b); if (u >= 0) { indeg[ai]++; csr_off[u + 1]++; } }
            if (k >= g_base) { int u = sig_to_a(k); if (u >= 0) { indeg[ai]++; csr_off[u + 1]++; } }
        }
        for (int ai = num_act_g; ai < VA; ai++) {
            const auto& m = arith.macros[act_id[ai] - G];
            for (int s : m.inA_sig) if (s >= g_base) { int u = sig_to_a(s); if (u >= 0) { indeg[ai]++; csr_off[u + 1]++; } }
            for (int s : m.inB_sig) if (s >= g_base) { int u = sig_to_a(s); if (u >= 0) { indeg[ai]++; csr_off[u + 1]++; } }
        }
        for (int u = 0; u < VA; u++) csr_off[u + 1] += csr_off[u];
        std::vector<int32_t> csr_to(csr_off[VA]);
        std::vector<int32_t> csr_pos = csr_off;
        for (int ai = 0; ai < num_act_g; ai++) {
            int g = act_id[ai];
            int a = in0_p[g], b = in1_p[g], k = in2_p[g];
            if (a >= g_base) { int u = sig_to_a(a); if (u >= 0) csr_to[csr_pos[u]++] = ai; }
            if (b >= g_base) { int u = sig_to_a(b); if (u >= 0) csr_to[csr_pos[u]++] = ai; }
            if (k >= g_base) { int u = sig_to_a(k); if (u >= 0) csr_to[csr_pos[u]++] = ai; }
        }
        for (int ai = num_act_g; ai < VA; ai++) {
            const auto& m = arith.macros[act_id[ai] - G];
            for (int s : m.inA_sig) if (s >= g_base) { int u = sig_to_a(s); if (u >= 0) csr_to[csr_pos[u]++] = ai; }
            for (int s : m.inB_sig) if (s >= g_base) { int u = sig_to_a(s); if (u >= 0) csr_to[csr_pos[u]++] = ai; }
        }

        std::vector<int32_t> ready_g, ready_m;
        ready_g.reserve(num_act_g + 16);
        ready_m.reserve(VA - num_act_g + 16);
        for (int ai = num_act_g - 1; ai >= 0; ai--) if (indeg[ai] == 0) ready_g.push_back(ai);
        for (int ai = VA - 1; ai >= num_act_g; ai--) if (indeg[ai] == 0) ready_m.push_back(ai);

        int visited = 0;
        while (!ready_g.empty() || !ready_m.empty()) {
            std::vector<int> sg, sm;
            while (!ready_g.empty()) {
                int u = ready_g.back(); ready_g.pop_back();
                sg.push_back(act_id[u]);
                visited++;
                for (int e = csr_off[u], ee = csr_off[u + 1]; e < ee; e++) {
                    int v = csr_to[e];
                    if (--indeg[v] == 0) {
                        if (v < num_act_g) ready_g.push_back(v);
                        else ready_m.push_back(v);
                    }
                }
            }
            if (!ready_m.empty()) {
                int u = ready_m.back(); ready_m.pop_back();
                sm.push_back(act_id[u] - G);
                visited++;
                for (int e = csr_off[u], ee = csr_off[u + 1]; e < ee; e++) {
                    int v = csr_to[e];
                    if (--indeg[v] == 0) {
                        if (v < num_act_g) ready_g.push_back(v);
                        else ready_m.push_back(v);
                    }
                }
            }
            stage_scalar_orig.push_back(std::move(sg));
            stage_macros.push_back(std::move(sm));
        }
        if (visited != VA) {
            use_macros = false;
            stage_scalar_orig.clear();
            stage_macros.clear();
            std::fill(seq_vis.begin(), seq_vis.end(), 0);
        }
    }
    if (!use_macros) {
        stage_macros.assign(1, {});
    }

    const int num_mouts = use_macros ? arith.num_mouts : 0;
    const int mout_base = 1 + I + F;
    const int first_gate = mout_base + num_mouts;

    std::unique_ptr<uint32_t[]> sig_to_lit_up(new uint32_t[N]);
    uint32_t* sig_to_lit = sig_to_lit_up.get();
    sig_to_lit[0] = 0;
    sig_to_lit[1] = 1;
    for (int s = 2; s < g_base; s++) sig_to_lit[s] = (uint32_t)(s - 1) << 1;
    if (use_macros) {
        for (const auto& m : arith.macros) {
            for (const auto& tp : m.taps) sig_to_lit[tp.orig_sig] = (uint32_t)(mout_base + tp.mout_idx) << 1;
        }
    }

    // 3. Simplify scalar gates (staged when use_macros; single-pass fused Post-Order DFS when pure scalar!)
    size_t est_scalar = 0;
    if (use_macros) { for (const auto& sg : stage_scalar_orig) est_scalar += sg.size(); }
    else est_scalar = (size_t)G;

    std::vector<SimpGate> raw_gates;
    raw_gates.reserve(est_scalar + 16);
    std::vector<int> raw_stage;
    if (use_macros) raw_stage.reserve(est_scalar + 16);
    auto htab = std::make_unique<FastGateCache>();
    htab->init();
    int cur_stage_id = 0;
    int visited_g = 0, simp_hits = 0, tt2_hits = 0;
    bool en_1lvl = true, en_tt2 = true, en_htab = true;

    auto make_and_impl = [&](auto& self_and, auto& self_xor, auto& from_tt2, uint32_t a, uint32_t b) -> uint32_t {
        if (a == 0 || b == 0) return 0;
        if (a == 1) return b;
        if (b == 1) return a;
        if (a == b) return a;
        if ((a ^ 1u) == b) return 0;
        if (a > b) std::swap(a, b);

        if (en_1lvl) {
            for (int pass = 0; pass < 2; pass++) {
                uint32_t x = (pass == 0) ? a : b;
                uint32_t y = (pass == 0) ? b : a;
                uint32_t ny = y >> 1;
                if ((int)ny >= first_gate) {
                    const SimpGate& gy = raw_gates[ny - first_gate];
                    uint32_t inv_y = y & 1u;
                    if (gy.op == 0) {
                        if ((gy.l0 >> 1) == (x >> 1) || (gy.l1 >> 1) == (x >> 1)) {
                            simp_hits++;
                            uint32_t u = ((gy.l0 >> 1) == (x >> 1)) ? gy.l0 : gy.l1;
                            uint32_t c_lit = ((gy.l0 >> 1) == (x >> 1)) ? gy.l1 : gy.l0;
                            bool u_same = (u == x);
                            if (inv_y == 0) return u_same ? self_and(self_and, self_xor, from_tt2, x, c_lit) : 0u;
                            else return u_same ? self_and(self_and, self_xor, from_tt2, x, c_lit ^ 1u) : x;
                        }
                    } else if (gy.op == 1) {
                        if ((gy.l0 >> 1) == (x >> 1) || (gy.l1 >> 1) == (x >> 1)) {
                            simp_hits++;
                            uint32_t u = ((gy.l0 >> 1) == (x >> 1)) ? gy.l0 : gy.l1;
                            uint32_t c_lit = ((gy.l0 >> 1) == (x >> 1)) ? gy.l1 : gy.l0;
                            uint32_t flip = (u != x ? 1u : 0u) ^ inv_y;
                            return self_and(self_and, self_xor, from_tt2, x, c_lit ^ flip ^ 1u);
                        }
                    }
                }
            }
        }
        if (en_tt2) {
            uint32_t na = a >> 1, nb = b >> 1;
            if ((int)na >= first_gate && (int)nb >= first_gate) {
                const SimpGate& ga = raw_gates[na - first_gate];
                const SimpGate& gb = raw_gates[nb - first_gate];
                if (ga.op < 2 && gb.op < 2) {
                    uint32_t a0 = ga.l0 >> 1, a1 = ga.l1 >> 1;
                    uint32_t b0 = gb.l0 >> 1, b1 = gb.l1 >> 1;
                    if (a0 > a1) std::swap(a0, a1);
                    if (b0 > b1) std::swap(b0, b1);
                    if (a0 == b0 && a1 == b1 && a0 != a1) {
                        tt2_hits++;
                        uint32_t tt = 0;
                        for (uint32_t idx = 0; idx < 4; idx++) {
                            uint32_t v0 = idx & 1u, v1 = (idx >> 1) & 1u;
                            uint32_t ua = (((ga.l0 >> 1) == a0 ? v0 : v1) ^ (ga.l0 & 1u));
                            uint32_t va = (((ga.l1 >> 1) == a0 ? v0 : v1) ^ (ga.l1 & 1u));
                            uint32_t ra = ((ga.op == 0) ? (ua & va) : (ua ^ va)) ^ (a & 1u);
                            uint32_t ub = (((gb.l0 >> 1) == a0 ? v0 : v1) ^ (gb.l0 & 1u));
                            uint32_t vb = (((gb.l1 >> 1) == a0 ? v0 : v1) ^ (gb.l1 & 1u));
                            uint32_t rb = ((gb.op == 0) ? (ub & vb) : (ub ^ vb)) ^ (b & 1u);
                            tt |= ((ra & rb) << idx);
                        }
                        return from_tt2(self_and, self_xor, from_tt2, tt, a0 << 1, a1 << 1);
                    }
                }
            }
        }

        uint32_t new_gi = (uint32_t)raw_gates.size();
        if (en_htab) {
            uint32_t found_gi = htab->find_or_insert(raw_gates, 0, a, b, 0, new_gi);
            if (found_gi != 0xFFFFFFFFu) { simp_hits++; return (uint32_t)(first_gate + found_gi) << 1; }
        }
        raw_gates.push_back({0, a, b, 0});
        if (use_macros) raw_stage.push_back(cur_stage_id);
        return (uint32_t)(first_gate + new_gi) << 1;
    };

    auto make_xor_impl = [&](auto& self_and, auto& self_xor, auto& from_tt2, uint32_t a, uint32_t b) -> uint32_t {
        if (a == 0) return b;
        if (a == 1) return b ^ 1u;
        if (b == 0) return a;
        if (b == 1) return a ^ 1u;
        if (a == b) return 0;
        if ((a ^ 1u) == b) return 1;
        uint32_t inv = (a & 1u) ^ (b & 1u);
        a &= ~1u;
        b &= ~1u;
        if (a > b) std::swap(a, b);

        if (en_1lvl) {
            for (int pass = 0; pass < 2; pass++) {
                uint32_t x = (pass == 0) ? a : b;
                uint32_t y = (pass == 0) ? b : a;
                uint32_t ny = y >> 1;
                if ((int)ny >= first_gate) {
                    const SimpGate& gy = raw_gates[ny - first_gate];
                    if (gy.op == 1) {
                        if (gy.l0 == x) { simp_hits++; return gy.l1 ^ inv; }
                        if (gy.l1 == x) { simp_hits++; return gy.l0 ^ inv; }
                        if ((gy.l0 ^ 1u) == x) { simp_hits++; return gy.l1 ^ inv ^ 1u; }
                        if ((gy.l1 ^ 1u) == x) { simp_hits++; return gy.l0 ^ inv ^ 1u; }
                    } else if (gy.op == 0) {
                        if ((gy.l0 >> 1) == (x >> 1) || (gy.l1 >> 1) == (x >> 1)) {
                            simp_hits++;
                            uint32_t u = ((gy.l0 >> 1) == (x >> 1)) ? gy.l0 : gy.l1;
                            uint32_t c_lit = ((gy.l0 >> 1) == (x >> 1)) ? gy.l1 : gy.l0;
                            if (u == x) return self_and(self_and, self_xor, from_tt2, x, c_lit ^ 1u) ^ inv;
                            else return self_and(self_and, self_xor, from_tt2, x ^ 1u, c_lit ^ 1u) ^ 1u ^ inv;
                        }
                    }
                }
            }
        }
        if (en_tt2) {
            uint32_t na = a >> 1, nb = b >> 1;
            if ((int)na >= first_gate && (int)nb >= first_gate) {
                const SimpGate& ga = raw_gates[na - first_gate];
                const SimpGate& gb = raw_gates[nb - first_gate];
                if (ga.op < 2 && gb.op < 2) {
                    uint32_t a0 = ga.l0 >> 1, a1 = ga.l1 >> 1;
                    uint32_t b0 = gb.l0 >> 1, b1 = gb.l1 >> 1;
                    if (a0 > a1) std::swap(a0, a1);
                    if (b0 > b1) std::swap(b0, b1);
                    if (a0 == b0 && a1 == b1 && a0 != a1) {
                        tt2_hits++;
                        uint32_t tt = 0;
                        for (uint32_t idx = 0; idx < 4; idx++) {
                            uint32_t v0 = idx & 1u, v1 = (idx >> 1) & 1u;
                            uint32_t ua = (((ga.l0 >> 1) == a0 ? v0 : v1) ^ (ga.l0 & 1u));
                            uint32_t va = (((ga.l1 >> 1) == a0 ? v0 : v1) ^ (ga.l1 & 1u));
                            uint32_t ra = ((ga.op == 0) ? (ua & va) : (ua ^ va));
                            uint32_t ub = (((gb.l0 >> 1) == a0 ? v0 : v1) ^ (gb.l0 & 1u));
                            uint32_t vb = (((gb.l1 >> 1) == a0 ? v0 : v1) ^ (gb.l1 & 1u));
                            uint32_t rb = ((gb.op == 0) ? (ub & vb) : (ub ^ vb));
                            tt |= ((ra ^ rb ^ inv) << idx);
                        }
                        return from_tt2(self_and, self_xor, from_tt2, tt, a0 << 1, a1 << 1);
                    }
                }
            }
        }

        uint32_t new_gi = (uint32_t)raw_gates.size();
        if (en_htab) {
            uint32_t found_gi = htab->find_or_insert(raw_gates, 1, a, b, 0, new_gi);
            if (found_gi != 0xFFFFFFFFu) { simp_hits++; return ((uint32_t)(first_gate + found_gi) << 1) ^ inv; }
        }
        raw_gates.push_back({1, a, b, 0});
        if (use_macros) raw_stage.push_back(cur_stage_id);
        return ((uint32_t)(first_gate + new_gi) << 1) ^ inv;
    };

    auto from_tt2_impl = [&](auto& self_and, auto& self_xor, auto& self_tt, uint32_t tt, uint32_t x0, uint32_t x1) -> uint32_t {
        switch (tt) {
            case 0x0: return 0;
            case 0xF: return 1;
            case 0xA: return x0;
            case 0x5: return x0 ^ 1u;
            case 0xC: return x1;
            case 0x3: return x1 ^ 1u;
            case 0x6: return self_xor(self_and, self_xor, self_tt, x0, x1);
            case 0x9: return self_xor(self_and, self_xor, self_tt, x0, x1) ^ 1u;
            case 0x8: return self_and(self_and, self_xor, self_tt, x0, x1);
            case 0x7: return self_and(self_and, self_xor, self_tt, x0, x1) ^ 1u;
            case 0x4: return self_and(self_and, self_xor, self_tt, x0 ^ 1u, x1);
            case 0xB: return self_and(self_and, self_xor, self_tt, x0 ^ 1u, x1) ^ 1u;
            case 0x2: return self_and(self_and, self_xor, self_tt, x0, x1 ^ 1u);
            case 0xD: return self_and(self_and, self_xor, self_tt, x0, x1 ^ 1u) ^ 1u;
            case 0x1: return self_and(self_and, self_xor, self_tt, x0 ^ 1u, x1 ^ 1u);
            case 0xE: return self_and(self_and, self_xor, self_tt, x0 ^ 1u, x1 ^ 1u) ^ 1u;
            default: return 0;
        }
    };

    auto make_and = [&](uint32_t a, uint32_t b) { return make_and_impl(make_and_impl, make_xor_impl, from_tt2_impl, a, b); };
    auto make_xor = [&](uint32_t a, uint32_t b) { return make_xor_impl(make_and_impl, make_xor_impl, from_tt2_impl, a, b); };
    auto make_mux = [&](uint32_t s, uint32_t a, uint32_t b) -> uint32_t {
        if (s == 0) return a;
        if (s == 1) return b;
        if (s & 1u) { s ^= 1u; std::swap(a, b); }
        if (a == b) return a;
        if ((a ^ 1u) == b) return make_xor(s, a);
        if (a == 0) return make_and(s, b);
        if (a == 1) return make_and(s, b ^ 1u) ^ 1u;
        if (b == 0) return make_and(s ^ 1u, a);
        if (b == 1) return make_and(s ^ 1u, a ^ 1u) ^ 1u;
        if (a == s) return make_and(s, b);
        if (a == (s ^ 1u)) return make_and(s, b ^ 1u) ^ 1u;
        if (b == s) return make_and(s ^ 1u, a ^ 1u) ^ 1u;
        if (b == (s ^ 1u)) return make_and(s ^ 1u, a);
        uint32_t inv = a & 1u;
        a ^= inv;
        b ^= inv;
        uint32_t new_gi = (uint32_t)raw_gates.size();
        if (en_htab) {
            uint32_t found_gi = htab->find_or_insert(raw_gates, 2, s, a, b, new_gi);
            if (found_gi != 0xFFFFFFFFu) { simp_hits++; return ((uint32_t)(first_gate + found_gi) << 1) ^ inv; }
        }
        raw_gates.push_back({2, s, a, b});
        if (use_macros) raw_stage.push_back(cur_stage_id);
        return ((uint32_t)(first_gate + new_gi) << 1) ^ inv;
    };

    const int num_stages = use_macros ? (int)stage_scalar_orig.size() : 1;
    if (use_macros) {
        for (int s = 0; s < num_stages; s++) {
            cur_stage_id = s;
            for (int g : stage_scalar_orig[s]) {
                uint8_t tp = c.type[g];
                uint32_t a = sig_to_lit[c.in0[g]];
                uint32_t b = (tp != 6) ? sig_to_lit[c.in1[g]] : 0u;
                uint32_t k = (tp == 7) ? sig_to_lit[c.in2[g]] : 0u;
                uint32_t res = 0;
                switch (tp) {
                    case 0: res = make_and(a, b); break;
                    case 1: res = make_and(a ^ 1u, b ^ 1u) ^ 1u; break;
                    case 2: res = make_xor(a, b); break;
                    case 3: res = make_and(a, b) ^ 1u; break;
                    case 4: res = make_and(a ^ 1u, b ^ 1u); break;
                    case 5: res = make_xor(a, b) ^ 1u; break;
                    case 6: res = a ^ 1u; break;
                    case 7: res = make_mux(a, b, k); break;
                }
                sig_to_lit[g_base + g] = res;
            }
        }
    } else {
        // Pack 4 SoA gate arrays into 16B AoS in parallel (4x fewer cache misses during DFS!)
        struct PackedG { int32_t in0, in1, in2; uint8_t tp; };
        std::unique_ptr<PackedG[]> pg_up(new PackedG[std::max(1, G)]);
        PackedG* pg = pg_up.get();
        const uint8_t* tp_p = c.type.data();
        const int* in0_p = c.in0.data();
        const int* in1_p = c.in1.data();
        const int* in2_p = c.in2.data();
        if (G >= 16384) {
            #pragma omp parallel for schedule(static) num_threads(8)
            for (int g = 0; g < G; g++) pg[g] = { in0_p[g], in1_p[g], in2_p[g], tp_p[g] };
        } else {
            for (int g = 0; g < G; g++) pg[g] = { in0_p[g], in1_p[g], in2_p[g], tp_p[g] };
        }

        // Single-pass fused COI + Iterative Post-Order DFS + Adaptive Simplify!
        std::vector<int32_t> roots;
        roots.reserve(F + O + 64);
        std::vector<int32_t> stk;
        stk.reserve(G + 64);
        const int* d_p = c.d.data();

        auto touch_non_gate = [&](int s) {
            if (s >= ff_base && s < g_base && !seq_vis[s]) {
                seq_vis[s] = 2;
                roots.push_back(d_p[s - ff_base]);
            }
        };
        for (int j = 0; j < O; j++) {
            if (!o_is_px[j]) {
                int s = c.out[j];
                if (s >= g_base) roots.push_back(s);
                else touch_non_gate(s);
            }
        }
        for (const auto& px : pure_xor_outs) {
            for (int f : px.ff_idx) touch_non_gate(ff_base + f);
        }

        for (size_t ri = 0; ri < roots.size(); ri++) {
            int r = roots[ri];
            if (r < g_base) { touch_non_gate(r); continue; }
            if (seq_vis[r] == 2) continue;
            stk.push_back(r);
            while (!stk.empty()) {
                int u = stk.back();
                uint8_t vu = seq_vis[u];
                if (vu == 2) { stk.pop_back(); continue; }
                const PackedG& g = pg[u - g_base];
                uint8_t tp = g.tp;
                if (vu == 0) {
                    seq_vis[u] = 1;
                    if (g.in0 >= g_base) { if (seq_vis[g.in0] == 0) stk.push_back(g.in0); }
                    else touch_non_gate(g.in0);
                    if (tp != 6) {
                        if (g.in1 >= g_base) { if (seq_vis[g.in1] == 0) stk.push_back(g.in1); }
                        else touch_non_gate(g.in1);
                        if (tp == 7) {
                            if (g.in2 >= g_base) { if (seq_vis[g.in2] == 0) stk.push_back(g.in2); }
                            else touch_non_gate(g.in2);
                        }
                    }
                } else {
                    stk.pop_back();
                    seq_vis[u] = 2;
                    uint32_t a = sig_to_lit[g.in0];
                    uint32_t b = (tp != 6) ? sig_to_lit[g.in1] : 0u;
                    uint32_t k = (tp == 7) ? sig_to_lit[g.in2] : 0u;
                    uint32_t res = 0;
                    switch (tp) {
                        case 0: res = make_and(a, b); break;
                        case 1: res = make_and(a ^ 1u, b ^ 1u) ^ 1u; break;
                        case 2: res = make_xor(a, b); break;
                        case 3: res = make_and(a, b) ^ 1u; break;
                        case 4: res = make_and(a ^ 1u, b ^ 1u); break;
                        case 5: res = make_xor(a, b) ^ 1u; break;
                        case 6: res = a ^ 1u; break;
                        case 7: res = make_mux(a, b, k); break;
                    }
                    sig_to_lit[u] = res;
                    if (++visited_g == 32768) {
                        if (tt2_hits < 64) en_tt2 = false;
                        if (simp_hits < 320) { en_1lvl = false; en_htab = false; }
                    }
                }
            }
        }
    }

    // 4. Backward DCE from d, out, and all macro inputs!
    const int num_raw = (int)raw_gates.size();
    std::vector<uint8_t> live(num_raw, 0);
    auto mark_lit = [&](uint32_t l) {
        int nid = (int)(l >> 1);
        if (nid >= first_gate) live[nid - first_gate] = 1;
    };
    for (int f = 0; f < F; f++) if (seq_vis[ff_base + f]) mark_lit(sig_to_lit[c.d[f]]);
    for (int j = 0; j < O; j++) if (!o_is_px[j]) mark_lit(sig_to_lit[c.out[j]]);
    if (use_macros) {
        for (const auto& sm : stage_macros) {
            for (int mid : sm) {
                for (int s : arith.macros[mid].inA_sig) mark_lit(sig_to_lit[s]);
                for (int s : arith.macros[mid].inB_sig) mark_lit(sig_to_lit[s]);
            }
        }
    }
    for (int gi = num_raw - 1; gi >= 0; gi--) {
        if (!live[gi]) continue;
        const SimpGate& g = raw_gates[gi];
        mark_lit(g.l0);
        mark_lit(g.l1);
        if (g.op == 2) mark_lit(g.l2);
    }

    // 5. In-place compact live gates directly into raw_gates (eliminates 7.2MB cold allocation!)
    std::unique_ptr<uint32_t[]> o2n_up(new uint32_t[std::max(1, num_raw)]);
    uint32_t* old_to_new_lit = o2n_up.get();
    auto remap_lit = [&](uint32_t l) -> uint32_t {
        int nid = (int)(l >> 1);
        if (nid >= first_gate) return old_to_new_lit[nid - first_gate] ^ (l & 1u);
        return l;
    };

    SimplifiedDAG dag;
    dag.I = I;
    dag.F = F;
    dag.O = O;
    dag.num_mouts = num_mouts;
    dag.first_gate_node = first_gate;
    dag.stage_g_start.assign(num_stages + 1, 0);
    dag.stage_macros = std::move(stage_macros);
    if (use_macros) dag.macros = std::move(arith.macros);

    int out_idx = 0;
    int cur_s = 0;
    for (int gi = 0; gi < num_raw; gi++) {
        if (!live[gi]) continue;
        if (use_macros) {
            while (cur_s < raw_stage[gi]) {
                cur_s++;
                dag.stage_g_start[cur_s] = out_idx;
            }
        }
        SimpGate og = raw_gates[gi];
        uint32_t new_nid = (uint32_t)(first_gate + out_idx);
        uint32_t nl0 = remap_lit(og.l0);
        uint32_t nl1 = remap_lit(og.l1);
        uint32_t nl2 = (og.op == 2) ? remap_lit(og.l2) : 0u;

        if (og.op == 0) {
            if ((nl0 & 1u) && (nl1 & 1u)) {
                raw_gates[out_idx] = { 3, nl0 ^ 1u, nl1 ^ 1u, 0u };
                old_to_new_lit[gi] = (new_nid << 1) | 1u;
            } else {
                raw_gates[out_idx] = { 0, nl0, nl1, 0u };
                old_to_new_lit[gi] = (new_nid << 1);
            }
        } else if (og.op == 1) {
            uint32_t flip = (nl0 & 1u) ^ (nl1 & 1u);
            raw_gates[out_idx] = { 1, nl0 & ~1u, nl1 & ~1u, 0u };
            old_to_new_lit[gi] = (new_nid << 1) | flip;
        } else {
            if (nl0 & 1u) { nl0 ^= 1u; std::swap(nl1, nl2); }
            uint32_t flip = nl1 & 1u;
            nl1 ^= flip;
            nl2 ^= flip;
            raw_gates[out_idx] = { 2, nl0, nl1, nl2 };
            old_to_new_lit[gi] = (new_nid << 1) | flip;
        }
        out_idx++;
    }
    raw_gates.resize(out_idx);
    dag.gates = std::move(raw_gates);
    while (cur_s < num_stages) {
        cur_s++;
        dag.stage_g_start[cur_s] = out_idx;
    }

    dag.d_lit.resize(F);
    for (int f = 0; f < F; f++) {
        dag.d_lit[f] = seq_vis[ff_base + f] ? remap_lit(sig_to_lit[c.d[f]]) : 0u;
    }
    dag.o_lit.assign(O, 0u);
    for (int j = 0; j < O; j++) {
        if (!o_is_px[j]) dag.o_lit[j] = remap_lit(sig_to_lit[c.out[j]]);
    }
    dag.o_skip_store = std::move(o_is_px);
    dag.pure_xor_outs = std::move(pure_xor_outs);

    // Pack FFs contiguously per PureXorOut when disjoint -> sequential streaming XOR in eval_pure_xor_outs!
    if (!dag.pure_xor_outs.empty() && F > 0) {
        std::vector<uint8_t> seen_ff(F, 0);
        bool disjoint = true;
        for (const auto& px : dag.pure_xor_outs) {
            for (int f : px.ff_idx) {
                if (seen_ff[f]) { disjoint = false; break; }
                seen_ff[f] = 1;
            }
            if (!disjoint) break;
        }
        if (disjoint) {
            dag.ff_phys.assign(F, -1);
            int slot = 0;
            for (auto& px : dag.pure_xor_outs) {
                px.ff_contig_start = slot;
                px.ff_contig_len = (int32_t)px.ff_idx.size();
                for (int f : px.ff_idx) dag.ff_phys[f] = slot++;
            }
            for (int f = 0; f < F; f++) if (dag.ff_phys[f] < 0) dag.ff_phys[f] = slot++;
            dag.total_ff_slots = slot;
        }
    }

    if (use_macros) {
        dag.macro_inA_base.resize(dag.macros.size(), 0);
        dag.macro_inB_base.resize(dag.macros.size(), 0);
        for (size_t mid = 0; mid < dag.macros.size(); mid++) {
            const auto& m = dag.macros[mid];
            dag.macro_inA_base[mid] = (int)dag.min_lits.size();
            for (int s : m.inA_sig) dag.min_lits.push_back(remap_lit(sig_to_lit[s]));
            dag.macro_inB_base[mid] = (int)dag.min_lits.size();
            for (int s : m.inB_sig) dag.min_lits.push_back(remap_lit(sig_to_lit[s]));
        }
    }
    return dag;
}

// ============================================================================
// Direct-to-VirtualAlloc x86-64 AVX2 Emitter
// ============================================================================
struct JitBuffer {
    uint8_t* ptr = nullptr;
    size_t size = 0;
    size_t capacity = 0;
    JitBuffer() = default;
    ~JitBuffer() { release(); }
    JitBuffer(const JitBuffer&) = delete;
    JitBuffer& operator=(const JitBuffer&) = delete;
    JitBuffer(JitBuffer&& o) noexcept : ptr(o.ptr), size(o.size), capacity(o.capacity) {
        o.ptr = nullptr; o.size = 0; o.capacity = 0;
    }
    JitBuffer& operator=(JitBuffer&& o) noexcept {
        if (this != &o) {
            release();
            ptr = o.ptr; size = o.size; capacity = o.capacity;
            o.ptr = nullptr; o.size = 0; o.capacity = 0;
        }
        return *this;
    }
    bool allocate(size_t cap) {
#ifdef _WIN32
        capacity = (cap + 4095) & ~size_t(4095);
        ptr = (uint8_t*)VirtualAlloc(nullptr, capacity, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
        size = 0;
        return ptr != nullptr;
#else
        return false;
#endif
    }
    void make_executable(size_t used_size) {
#ifdef _WIN32
        size = used_size;
        if (ptr && size > 0) {
            DWORD old_prot = 0;
            VirtualProtect(ptr, size, PAGE_EXECUTE_READ, &old_prot);
            FlushInstructionCache(GetCurrentProcess(), ptr, size);
        }
#endif
    }
    void release() {
#ifdef _WIN32
        if (ptr) { VirtualFree(ptr, 0, MEM_RELEASE); ptr = nullptr; size = 0; capacity = 0; }
#endif
    }
};

struct RawEmitter {
    uint8_t* base = nullptr;
    uint8_t* p = nullptr;

    inline size_t pos() const { return (size_t)(p - base); }
    inline void u8(uint8_t x) { *p++ = x; }
    inline void i32(int32_t x) { std::memcpy(p, &x, 4); p += 4; }

    inline void vex_rrr(uint8_t op, int dst, int src1, int src2) {
        if (op != 0xDF && src2 >= 8 && src1 < 8) std::swap(src1, src2);
        uint8_t R = (dst < 8) ? 0x80u : 0x00u;
        uint8_t vvvv = (uint8_t)(((~src1) & 15) << 3);
        if (src2 < 8) {
            p[0] = 0xC5;
            p[1] = R | vvvv | 0x05;
            p[2] = op;
            p[3] = (uint8_t)(0xC0 | ((dst & 7) << 3) | (src2 & 7));
            p += 4;
        } else {
            p[0] = 0xC4;
            p[1] = R | 0x41;
            p[2] = vvvv | 0x05;
            p[3] = op;
            p[4] = (uint8_t)(0xC0 | ((dst & 7) << 3) | (src2 & 7));
            p += 5;
        }
    }

    inline void vex_rrm(uint8_t op, int dst, int src1, int base_reg, int32_t disp) {
        uint8_t R = (dst < 8) ? 0x80u : 0x00u;
        uint8_t vvvv = (uint8_t)(((~src1) & 15) << 3);
        if (base_reg < 8) {
            p[0] = 0xC5;
            p[1] = R | vvvv | 0x05;
            p[2] = op;
            p += 3;
        } else {
            p[0] = 0xC4;
            p[1] = R | 0x41;
            p[2] = vvvv | 0x05;
            p[3] = op;
            p += 4;
        }
        uint8_t rm = (uint8_t)(base_reg & 7);
        uint8_t reg_f = (uint8_t)((dst & 7) << 3);
        if (disp == 0 && rm != 5) {
            *p++ = reg_f | rm;
        } else if (disp >= -128 && disp <= 127) {
            p[0] = 0x40 | reg_f | rm;
            p[1] = (uint8_t)(int8_t)disp;
            p += 2;
        } else {
            *p++ = 0x80 | reg_f | rm;
            std::memcpy(p, &disp, 4);
            p += 4;
        }
    }

    inline void vpand_r(int d, int a, int b) { vex_rrr(0xDB, d, a, b); }
    inline void vpor_r(int d, int a, int b)  { vex_rrr(0xEB, d, a, b); }
    inline void vpxor_r(int d, int a, int b) { vex_rrr(0xEF, d, a, b); }
    inline void vpandn_r(int d, int a, int b){ vex_rrr(0xDF, d, a, b); }

    inline void vpand_m(int d, int a, int breg, int32_t disp) { vex_rrm(0xDB, d, a, breg, disp); }
    inline void vpor_m(int d, int a, int breg, int32_t disp)  { vex_rrm(0xEB, d, a, breg, disp); }
    inline void vpxor_m(int d, int a, int breg, int32_t disp) { vex_rrm(0xEF, d, a, breg, disp); }
    inline void vpandn_m(int d, int a, int breg, int32_t disp){ vex_rrm(0xDF, d, a, breg, disp); }

    inline void vmovdqa_load(int d, int breg, int32_t disp)  { vex_rrm(0x6F, d, 0, breg, disp); }
    inline void vmovdqa_store(int breg, int32_t disp, int s) { vex_rrm(0x7F, s, 0, breg, disp); }

    inline void vmovdqa_xmm_rsp(int r, int32_t disp, bool store) {
        uint8_t R = (r < 8) ? 0x80u : 0x00u;
        u8(0xC5);
        u8(R | 0x79);
        u8(store ? 0x7F : 0x6F);
        uint8_t reg_f = (uint8_t)((r & 7) << 3);
        if (disp == 0) {
            u8(0x04 | reg_f); u8(0x24);
        } else if (disp >= -128 && disp <= 127) {
            u8(0x44 | reg_f); u8(0x24); u8((uint8_t)(int8_t)disp);
        } else {
            u8(0x84 | reg_f); u8(0x24); i32(disp);
        }
    }

    inline void lea_rax_disp32(int reg, int32_t disp) {
        u8(reg < 8 ? 0x48 : 0x4C);
        u8(0x8D);
        u8((uint8_t)(0x80 | ((reg & 7) << 3) | 0));
        i32(disp);
    }

    void emit_prologue(int32_t hot_off) {
        u8(0x53); u8(0x55); u8(0x56); u8(0x57);
        u8(0x41); u8(0x54); u8(0x41); u8(0x55); u8(0x41); u8(0x56); u8(0x41); u8(0x57);
        u8(0x48); u8(0x81); u8(0xEC); i32(168);
        for (int r = 6; r < 16; r++) vmovdqa_xmm_rsp(r, (r - 6) * 16, true);
        u8(0x48); u8(0x89); u8(0xC8); // mov rax, rcx
        u8(0x48); u8(0x89); u8(0xD6); // mov rsi, rdx
        u8(0x4C); u8(0x89); u8(0xC7); // mov rdi, r8
        static const int hot_bases[11] = { 1, 2, 3, 5, 8, 9, 10, 11, 13, 14, 15 };
        for (int k = 0; k < 11; k++) lea_rax_disp32(hot_bases[k], hot_off + 128 + k * 256);
    }

    void emit_epilogue() {
        for (int r = 6; r < 16; r++) vmovdqa_xmm_rsp(r, (r - 6) * 16, false);
        u8(0xC5); u8(0xF8); u8(0x77);
        u8(0x48); u8(0x81); u8(0xC4); i32(168);
        u8(0x41); u8(0x5F); u8(0x41); u8(0x5E); u8(0x41); u8(0x5D); u8(0x41); u8(0x5C);
        u8(0x5F); u8(0x5E); u8(0x5D); u8(0x5B);
        u8(0xC3);
    }
};

struct CompiledCircuit {
    std::vector<JitBuffer> code_bufs;
    bool valid = false;
    size_t total_code_bytes = 0;
    using JitFn = void (*)(uint8_t* state_base, uint8_t* ff_cur, uint8_t* ff_nxt);
    std::vector<std::vector<JitFn>> stage_chunks;
    std::vector<std::vector<int>> stage_macros;
    std::vector<ArithMacro> macros;
    std::vector<int32_t> mout_phys_slot;
    std::vector<int32_t> mout_direct_ff;
    std::vector<int> min_slot_for_idx;
    std::vector<PureXorOut> pure_xor_outs;
    int32_t off_const0 = 0;
    int32_t off_const1 = 0;
    int32_t off_pi = 0;
    int32_t off_out = 0;
    int32_t off_mout = 0;
    int32_t off_min = 0;
    int32_t off_hot = 0;
    int32_t off_cold = 0;
    size_t state_bytes = 0;

    inline void run_stage(int s, uint8_t* state, uint8_t* ff_cur, uint8_t* ff_nxt) const {
        for (JitFn fn : stage_chunks[s]) fn(state, ff_cur, ff_nxt);
    }
};

static CompiledCircuit compile_dag_jit(SimplifiedDAG& dag) {
    const int I = dag.I, F = dag.F, O = dag.O;
    const int num_mouts = dag.num_mouts;
    const int mout_base = 1 + I + F;
    const int first_gate = dag.first_gate_node;
    const int G = (int)dag.gates.size();
    const int total_nodes = first_gate + G;
    const int num_stages = (int)dag.stage_macros.size();
    const int INF = std::numeric_limits<int>::max();

    // Assign dedicated macro_in slots ONLY for macro inputs that come from scalar gates!
    std::vector<int> min_slot_for_idx(dag.min_lits.size(), -1);
    std::vector<int> min_head(G, -1);
    int num_mins = 0;
    if (!dag.min_lits.empty()) {
        std::vector<int> gate_to_min_slot(G, -1);
        for (size_t k = 0; k < dag.min_lits.size(); k++) {
            int nid = (int)(dag.min_lits[k] >> 1);
            if (nid >= first_gate) {
                int gi = nid - first_gate;
                if (gate_to_min_slot[gi] < 0) {
                    gate_to_min_slot[gi] = num_mins++;
                    min_head[gi] = gate_to_min_slot[gi];
                }
                min_slot_for_idx[k] = gate_to_min_slot[gi];
            }
        }
    }

    auto get_ff_off = [&](int f) -> int32_t {
        return dag.ff_phys.empty() ? (f * 32) : (dag.ff_phys[f] * 32);
    };

    std::vector<int> ff_head(G, -1), ff_nxt_link(F, -1);
    std::vector<int> out_head(G, -1), out_nxt_link(O, -1);
    std::vector<int> non_gate_ff, non_gate_out;
    for (int f = 0; f < F; f++) {
        if (!dag.ff_skip_store.empty() && dag.ff_skip_store[f]) continue;
        int nid = (int)(dag.d_lit[f] >> 1);
        if (nid >= first_gate) {
            int gi = nid - first_gate;
            ff_nxt_link[f] = ff_head[gi];
            ff_head[gi] = f;
        } else {
            non_gate_ff.push_back(f);
        }
    }
    for (int j = 0; j < O; j++) {
        if (!dag.o_skip_store.empty() && dag.o_skip_store[j]) continue;
        int nid = (int)(dag.o_lit[j] >> 1);
        if (nid >= first_gate) {
            int gi = nid - first_gate;
            out_nxt_link[j] = out_head[gi];
            out_head[gi] = j;
        } else {
            non_gate_out.push_back(j);
        }
    }

    // Partition stages into JIT jobs (splitting large stages >= 24k gates into 8 parallel chunks!)
    struct JitJob {
        int stage_id;
        int g0, g1;
        bool emit_non_gate_tail;
    };
    std::vector<JitJob> jobs;
    std::vector<int> chunk_end_of_gate(G, G);
    const bool has_macros = !dag.macros.empty();
    for (int s = 0; s < num_stages; s++) {
        int g0 = dag.stage_g_start[s];
        int g1 = dag.stage_g_start[s + 1];
        bool is_last_and_no_macros = (s == num_stages - 1 && !has_macros);
        int len = g1 - g0;
        if (len == 0 && !is_last_and_no_macros) continue;
        int nchunks = (len >= 24000) ? 8 : 1;
        for (int c = 0; c < nchunks; c++) {
            int cg0 = g0 + (int)((int64_t)len * c / nchunks);
            int cg1 = g0 + (int)((int64_t)len * (c + 1) / nchunks);
            if (cg0 == cg1 && !(c == nchunks - 1 && is_last_and_no_macros)) continue;
            jobs.push_back({ s, cg0, cg1, (c == nchunks - 1 && is_last_and_no_macros) });
            for (int i = cg0; i < cg1; i++) chunk_end_of_gate[i] = cg1;
        }
    }

    // Backward liveness pass (uninitialized next_use_in avoids zero-filling 5.4MB!)
    std::vector<int> last_use(total_nodes, -1);
    std::unique_ptr<int[]> next_use_in_up(new int[std::max<size_t>(1, (size_t)G * 3)]);
    int* next_use_in = next_use_in_up.get();
    std::vector<int> next_seen(total_nodes, INF);
    for (int i = G - 1; i >= 0; i--) {
        const SimpGate& g = dag.gates[i];
        int n_in = (g.op == 2) ? 3 : 2;
        uint32_t ls[3] = { g.l0, g.l1, g.l2 };
        for (int p = n_in - 1; p >= 0; p--) {
            int nid = (int)(ls[p] >> 1);
            next_use_in[(size_t)i * 3 + p] = next_seen[nid];
            if (last_use[nid] < i) last_use[nid] = i;
            next_seen[nid] = i;
        }
    }

    // Pre-assign cold slots (including all cross-chunk live gates) & compute exact peak hot slots!
    // For pure-scalar wide-window circuits (max_hot > 128), tighten hot_thresh to 384 so short-lived
    // gates keep disp8 hot slots 0..87 instead of getting evicted into disp32!
    std::vector<uint8_t> is_cold(G, 0);
    std::vector<int32_t> cold_slot(G, -1);
    std::vector<int> hot_die_cnt(G + 1, 0);
    std::vector<int32_t> cold_die_head(G + 1, -1), cold_die_nxt(G, -1);
    std::vector<int32_t> cold_free_stk;
    cold_free_stk.reserve(G / 8 + 64);
    int max_hot = 0;
    int32_t next_cold_bump = 0;
    auto run_hot_cold_assign = [&](int hot_thresh) {
        std::fill(is_cold.begin(), is_cold.end(), 0);
        std::fill(cold_slot.begin(), cold_slot.end(), -1);
        std::fill(hot_die_cnt.begin(), hot_die_cnt.end(), 0);
        std::fill(cold_die_head.begin(), cold_die_head.end(), -1);
        cold_free_stk.clear();
        int cur_hot = 0;
        max_hot = 0;
        next_cold_bump = 0;
        for (int i = 0; i < G; i++) {
            int lu = last_use[first_gate + i];
            if (lu > i) {
                if (lu - i > hot_thresh || lu >= chunk_end_of_gate[i]) {
                    is_cold[i] = 1;
                    int32_t sl;
                    if (!cold_free_stk.empty()) { sl = cold_free_stk.back(); cold_free_stk.pop_back(); }
                    else sl = next_cold_bump++;
                    cold_slot[i] = sl;
                    cold_die_nxt[i] = cold_die_head[lu];
                    cold_die_head[lu] = i;
                } else {
                    cur_hot++;
                    if (cur_hot > max_hot) max_hot = cur_hot;
                    hot_die_cnt[lu]++;
                }
            }
            cur_hot -= hot_die_cnt[i];
            for (int x = cold_die_head[i]; x != -1; x = cold_die_nxt[x]) {
                cold_free_stk.push_back(cold_slot[x]);
            }
        }
    };
    run_hot_cold_assign(2048);
    if (!has_macros && max_hot > 128) run_hot_cold_assign(384);
    int max_hot_slots = std::max(96, max_hot + 64);
    int max_cold_slots = std::max(1, (int)next_cold_bump + 16);

    // Recycle mout slots across macro + scalar execution steps, and detect pure-FF taps!
    std::vector<int32_t> mout_phys_slot(num_mouts, -1);
    std::vector<int32_t> mout_direct_ff(num_mouts, -1);
    int peak_mout_slots = 0;

    if (num_mouts > 0) {
        std::vector<int> scalar_stage_step(num_stages, 0);
        std::vector<int> macro_step(dag.macros.size(), -1);
        int cur_step = 0;
        for (int s = 0; s < num_stages; s++) {
            scalar_stage_step[s] = cur_step++;
            for (int mid : dag.stage_macros[s]) macro_step[mid] = cur_step++;
        }
        const int final_step = cur_step++;

        std::vector<int> mout_last_step(num_mouts, -1);
        std::vector<int> mout_ff_cnt(num_mouts, 0);
        std::vector<int> mout_first_ff(num_mouts, -1);
        std::vector<uint8_t> mout_has_non_direct(num_mouts, 0);

        for (int s = 0; s < num_stages; s++) {
            int st = scalar_stage_step[s];
            for (int i = dag.stage_g_start[s]; i < dag.stage_g_start[s + 1]; i++) {
                const SimpGate& g = dag.gates[i];
                int n_in = (g.op == 2) ? 3 : 2;
                uint32_t ls[3] = { g.l0, g.l1, g.l2 };
                for (int p = 0; p < n_in; p++) {
                    int nid = (int)(ls[p] >> 1);
                    if (nid >= mout_base && nid < first_gate) {
                        int mo = nid - mout_base;
                        if (st > mout_last_step[mo]) mout_last_step[mo] = st;
                        mout_has_non_direct[mo] = 1;
                    }
                }
            }
        }
        for (int s = 0; s < num_stages; s++) {
            for (int mid : dag.stage_macros[s]) {
                int st = macro_step[mid];
                if (!dag.macro_in_start.empty()) {
                    for (int idx = dag.macro_in_start[mid]; idx < dag.macro_in_end[mid]; idx++) {
                        int nid = (int)(dag.min_lits[idx] >> 1);
                        if (nid >= mout_base && nid < first_gate) {
                            int mo = nid - mout_base;
                            if (st > mout_last_step[mo]) mout_last_step[mo] = st;
                            mout_has_non_direct[mo] = 1;
                        }
                    }
                } else {
                    int W = dag.macros[mid].W;
                    int bases[2] = { dag.macro_inA_base[mid], dag.macro_inB_base[mid] };
                    for (int ab = 0; ab < 2; ab++) {
                        for (int k = 0; k < W; k++) {
                            int nid = (int)(dag.min_lits[bases[ab] + k] >> 1);
                            if (nid >= mout_base && nid < first_gate) {
                                int mo = nid - mout_base;
                                if (st > mout_last_step[mo]) mout_last_step[mo] = st;
                                mout_has_non_direct[mo] = 1;
                            }
                        }
                    }
                }
            }
        }
        for (int j : non_gate_out) {
            int nid = (int)(dag.o_lit[j] >> 1);
            if (nid >= mout_base && nid < first_gate) {
                int mo = nid - mout_base;
                mout_last_step[mo] = final_step;
                mout_has_non_direct[mo] = 1;
            }
        }
        for (int f : non_gate_ff) {
            uint32_t l = dag.d_lit[f];
            int nid = (int)(l >> 1);
            if (nid >= mout_base && nid < first_gate) {
                int mo = nid - mout_base;
                if (l & 1u) {
                    mout_last_step[mo] = final_step;
                    mout_has_non_direct[mo] = 1;
                } else {
                    mout_ff_cnt[mo]++;
                    mout_first_ff[mo] = f;
                }
            }
        }
        for (int mo = 0; mo < num_mouts; mo++) {
            if (!mout_has_non_direct[mo] && mout_ff_cnt[mo] == 1) {
                mout_direct_ff[mo] = mout_first_ff[mo];
            } else if (mout_ff_cnt[mo] > 0) {
                mout_last_step[mo] = final_step;
            }
        }

        std::vector<int> filtered_ngff;
        filtered_ngff.reserve(non_gate_ff.size());
        for (int f : non_gate_ff) {
            int nid = (int)(dag.d_lit[f] >> 1);
            if (nid >= mout_base && nid < first_gate && mout_direct_ff[nid - mout_base] == f) continue;
            filtered_ngff.push_back(f);
        }
        non_gate_ff.swap(filtered_ngff);

        std::vector<int> die_head(final_step + 1, -1), die_nxt(num_mouts, -1);
        for (int mo = 0; mo < num_mouts; mo++) {
            int ls = mout_last_step[mo];
            if (ls >= 0 && mout_direct_ff[mo] < 0) {
                die_nxt[mo] = die_head[ls];
                die_head[ls] = mo;
            }
        }
        std::vector<int32_t> free_stk;
        free_stk.reserve(num_mouts);
        int next_bump = 0;
        for (int s = 0; s < num_stages; s++) {
            int sst = scalar_stage_step[s];
            for (int mo = die_head[sst]; mo != -1; mo = die_nxt[mo]) {
                if (mout_phys_slot[mo] >= 0) free_stk.push_back(mout_phys_slot[mo]);
            }
            for (int mid : dag.stage_macros[s]) {
                int mst = macro_step[mid];
                for (const auto& tp : dag.macros[mid].taps) {
                    int mo = tp.mout_idx;
                    if (mout_direct_ff[mo] >= 0 || mout_last_step[mo] < 0) continue;
                    int32_t sl;
                    if (!free_stk.empty()) { sl = free_stk.back(); free_stk.pop_back(); }
                    else sl = next_bump++;
                    mout_phys_slot[mo] = sl;
                }
                for (int mo = die_head[mst]; mo != -1; mo = die_nxt[mo]) {
                    if (mout_phys_slot[mo] >= 0) free_stk.push_back(mout_phys_slot[mo]);
                }
            }
        }
        peak_mout_slots = next_bump;
    }

    // Add final macro epilogue job if needed
    if (has_macros && (!non_gate_ff.empty() || !non_gate_out.empty())) {
        jobs.push_back({ num_stages, G, G, true });
    }

    CompiledCircuit cc;
    int32_t cur_off = 0;
    cc.off_const0 = cur_off; cur_off += 32;
    cc.off_const1 = cur_off; cur_off += 32;
    cc.off_pi     = cur_off; cur_off += std::max(1, I) * 32;
    cc.off_out    = cur_off; cur_off += std::max(1, O) * 32;
    cc.off_mout   = cur_off; cur_off += peak_mout_slots * 32;
    cc.off_min    = cur_off; cur_off += num_mins * 32;
    cc.off_hot    = cur_off; cur_off += max_hot_slots * 32;
    cc.off_cold   = cur_off; cur_off += max_cold_slots * 32;
    cc.state_bytes = (size_t)cur_off + 64;

    cc.stage_macros = std::move(dag.stage_macros);
    cc.macros = std::move(dag.macros);

    const int total_jit_stages = num_stages + (has_macros ? 1 : 0);
    cc.stage_chunks.resize(total_jit_stages);

    struct MemLoc { int base; int32_t disp; };
    static const int hot_bases[11] = { 1, 2, 3, 5, 8, 9, 10, 11, 13, 14, 15 };
    auto get_hot_mem = [&](int32_t slot) -> MemLoc {
        if (slot < 88) return { hot_bases[slot >> 3], ((slot & 7) - 4) * 32 };
        return { 0, cc.off_hot + slot * 32 };
    };

    // Lambda to emit one JitJob [g0, g1) into RawEmitter em!
    auto emit_job = [&](const JitJob& job, RawEmitter& em) {
        const int g0 = job.g0, g1 = job.g1;
        const int len = g1 - g0;
        const int nid_lo = first_gate + g0;
        const int nid_hi = first_gate + g1;

        std::vector<int32_t> local_slot(len, -1);
        std::vector<int8_t> local_reg(len, -1);
        std::vector<uint8_t> local_in_mem(len, 0);

        int hot_words = (max_hot_slots + 63) >> 6;
        std::vector<uint64_t> hot_free(hot_words, ~0ULL);
        auto alloc_hot = [&]() -> int32_t {
            for (int w = 0; w < hot_words; w++) {
                uint64_t m = hot_free[w];
                if (m) {
                    int b = __builtin_ctzll(m);
                    hot_free[w] = m & (m - 1);
                    return (w << 6) | b;
                }
            }
            return 0; // unreachable due to max_hot_slots + 64
        };
        auto free_hot = [&](int32_t s) { hot_free[s >> 6] |= (1ULL << (s & 63)); };

        int reg_node[16];
        int reg_next[16];
        bool reg_dirty[16];
        uint16_t free_reg_mask = 0xFFFFu;
        for (int r = 0; r < 16; r++) { reg_node[r] = -1; reg_next[r] = INF; reg_dirty[r] = false; }

        auto get_nreg = [&](int nid) -> int {
            if (nid >= nid_lo && nid < nid_hi) return local_reg[nid - nid_lo];
            for (int r = 0; r < 16; r++) if (reg_node[r] == nid) return r;
            return -1;
        };
        auto set_nreg = [&](int nid, int8_t r) {
            if (nid >= nid_lo && nid < nid_hi) local_reg[nid - nid_lo] = r;
        };
        auto is_in_mem = [&](int nid) -> bool {
            if (nid >= nid_lo && nid < nid_hi) return local_in_mem[nid - nid_lo] != 0;
            return true;
        };
        auto set_in_mem = [&](int nid) {
            if (nid >= nid_lo && nid < nid_hi) local_in_mem[nid - nid_lo] = 1;
        };
        auto get_node_mem = [&](int nid) -> MemLoc {
            if (nid == 0) return { 0, cc.off_const0 };
            if (nid <= I) return { 0, cc.off_pi + (nid - 1) * 32 };
            if (nid < mout_base) return { 6, get_ff_off(nid - 1 - I) };
            if (nid < first_gate) return { 0, cc.off_mout + mout_phys_slot[nid - mout_base] * 32 };
            int gi = nid - first_gate;
            if (is_cold[gi]) return { 0, cc.off_cold + cold_slot[gi] * 32 };
            return get_hot_mem(local_slot[gi - g0]);
        };
        auto ensure_hot_slot = [&](int nid) {
            int gi = nid - first_gate;
            if (!is_cold[gi] && local_slot[gi - g0] < 0) local_slot[gi - g0] = alloc_hot();
        };

        auto spill_reg = [&](int r) {
            int nid = reg_node[r];
            if (nid < 0) return;
            if (reg_dirty[r] && reg_next[r] < INF) {
                if (!is_in_mem(nid)) {
                    ensure_hot_slot(nid);
                    MemLoc ml = get_node_mem(nid);
                    em.vmovdqa_store(ml.base, ml.disp, r);
                    set_in_mem(nid);
                }
            }
            set_nreg(nid, -1);
            reg_node[r] = -1;
            reg_next[r] = INF;
            reg_dirty[r] = false;
            free_reg_mask |= (uint16_t)(1u << r);
        };
        auto alloc_reg = [&](uint32_t pinned_mask) -> int {
            uint32_t avail = free_reg_mask & ~pinned_mask;
            if (avail) {
                int r = __builtin_ctz(avail);
                free_reg_mask &= (uint16_t)~(1u << r);
                return r;
            }
            int best = -1, best_nu = -1;
            bool best_dirty = true;
            for (int r = 0; r < 16; r++) {
                if (pinned_mask & (1u << r)) continue;
                int nu = reg_next[r];
                bool d = reg_dirty[r];
                if (best < 0 || nu > best_nu || (nu == best_nu && !d && best_dirty)) {
                    best = r; best_nu = nu; best_dirty = d;
                }
            }
            spill_reg(best);
            free_reg_mask &= (uint16_t)~(1u << best);
            return best;
        };
        auto load_into_reg = [&](int nid, int nu, uint32_t pinned_mask) -> int {
            int r = get_nreg(nid);
            if (r >= 0) return r;
            r = alloc_reg(pinned_mask);
            MemLoc ml = get_node_mem(nid);
            em.vmovdqa_load(r, ml.base, ml.disp);
            reg_node[r] = nid;
            reg_next[r] = nu;
            reg_dirty[r] = false;
            set_nreg(nid, (int8_t)r);
            return r;
        };
        auto finish_input_use = [&](int nid, int nu) {
            int r = get_nreg(nid);
            if (r >= 0) {
                reg_next[r] = nu;
                if (nu == INF) {
                    set_nreg(nid, -1);
                    reg_node[r] = -1;
                    reg_dirty[r] = false;
                    free_reg_mask |= (uint16_t)(1u << r);
                }
            }
            if (nu == INF && nid >= nid_lo && nid < nid_hi) {
                int gi = nid - first_gate;
                if (!is_cold[gi] && local_slot[gi - g0] >= 0) {
                    free_hot(local_slot[gi - g0]);
                    local_slot[gi - g0] = -1;
                }
            }
        };
        auto emit_binop = [&](int cur_step, int binop, int na, int nu_a, int nb, int nu_b, int dst_nid, int dst_nu) -> int {
            int ra = get_nreg(na);
            int rb = get_nreg(nb);
            if (binop != 3 && ra < 0 && rb >= 0) {
                std::swap(na, nb); std::swap(nu_a, nu_b); std::swap(ra, rb);
            }
            uint32_t pin = 0;
            if (rb >= 0) pin |= (1u << rb);
            if (ra < 0) ra = load_into_reg(na, nu_a, pin);
            pin |= (1u << ra);

            bool use_mem_b = (rb < 0);
            if (use_mem_b && nu_b < INF) {
                if (free_reg_mask & ~pin) {
                    if (nu_b - cur_step <= 64) {
                        rb = load_into_reg(nb, nu_b, pin);
                        use_mem_b = false;
                        pin |= (1u << rb);
                    }
                } else if (nu_b - cur_step <= 16) {
                    int max_nu = -1;
                    for (int r = 0; r < 16; r++) {
                        if (pin & (1u << r)) continue;
                        if (reg_next[r] > max_nu) max_nu = reg_next[r];
                    }
                    if (nu_b < max_nu) {
                        rb = load_into_reg(nb, nu_b, pin);
                        use_mem_b = false;
                        pin |= (1u << rb);
                    }
                }
            }

            int rd = -1;
            if (nu_a == INF && (na != nb || nu_b == INF)) rd = ra;
            else if (!use_mem_b && nu_b == INF) rd = rb;
            else rd = alloc_reg(pin);

            static const uint8_t opcodes[4] = { 0xDB, 0xEB, 0xEF, 0xDF };
            uint8_t opc = opcodes[binop];
            if (!use_mem_b) em.vex_rrr(opc, rd, ra, rb);
            else { MemLoc ml = get_node_mem(nb); em.vex_rrm(opc, rd, ra, ml.base, ml.disp); }

            if (na == nb) finish_input_use(na, std::min(nu_a, nu_b));
            else { finish_input_use(na, nu_a); finish_input_use(nb, nu_b); }

            if (reg_node[rd] >= 0) set_nreg(reg_node[rd], -1);
            free_reg_mask &= (uint16_t)~(1u << rd);
            reg_node[rd] = dst_nid;
            reg_next[rd] = dst_nu;
            reg_dirty[rd] = (dst_nu < INF);
            set_nreg(dst_nid, (int8_t)rd);
            return rd;
        };

        auto clamp_nu = [&](int nu) -> int { return (nu < g1) ? nu : INF; };

        em.emit_prologue(cc.off_hot);

        for (int i = g0; i < g1; i++) {
            const SimpGate& g = dag.gates[i];
            int dst_nid = first_gate + i;
            int raw_dst_nu = (last_use[dst_nid] > i) ? next_seen[dst_nid] : INF;
            int dst_nu = clamp_nu(raw_dst_nu);

            int rd = -1;
            if (g.op == 0) {
                int n0 = (int)(g.l0 >> 1), n1 = (int)(g.l1 >> 1);
                int p0 = (int)(g.l0 & 1u), p1 = (int)(g.l1 & 1u);
                int nu0 = clamp_nu(next_use_in[(size_t)i * 3 + 0]);
                int nu1 = clamp_nu(next_use_in[(size_t)i * 3 + 1]);
                if (p0 == 0 && p1 == 0) rd = emit_binop(i, 0, n0, nu0, n1, nu1, dst_nid, dst_nu);
                else if (p0 == 1 && p1 == 0) rd = emit_binop(i, 3, n0, nu0, n1, nu1, dst_nid, dst_nu);
                else rd = emit_binop(i, 3, n1, nu1, n0, nu0, dst_nid, dst_nu);
            } else if (g.op == 3) {
                int n0 = (int)(g.l0 >> 1), n1 = (int)(g.l1 >> 1);
                rd = emit_binop(i, 1, n0, clamp_nu(next_use_in[(size_t)i * 3 + 0]), n1, clamp_nu(next_use_in[(size_t)i * 3 + 1]), dst_nid, dst_nu);
            } else if (g.op == 1) {
                int n0 = (int)(g.l0 >> 1), n1 = (int)(g.l1 >> 1);
                rd = emit_binop(i, 2, n0, clamp_nu(next_use_in[(size_t)i * 3 + 0]), n1, clamp_nu(next_use_in[(size_t)i * 3 + 1]), dst_nid, dst_nu);
            } else {
                int ns = (int)(g.l0 >> 1), na = (int)(g.l1 >> 1), nb = (int)(g.l2 >> 1);
                int pb = (int)(g.l2 & 1u);
                int nus = clamp_nu(next_use_in[(size_t)i * 3 + 0]);
                int nua = clamp_nu(next_use_in[(size_t)i * 3 + 1]);
                int nub = clamp_nu(next_use_in[(size_t)i * 3 + 2]);

                int rs = get_nreg(ns), ra = get_nreg(na), rb = get_nreg(nb);
                uint32_t pin = 0;
                if (ra >= 0) pin |= (1u << ra);
                if (rb >= 0) pin |= (1u << rb);
                if (rs < 0) rs = load_into_reg(ns, nus, pin);
                pin |= (1u << rs);
                if (pb == 1 && rb < 0) {
                    rb = load_into_reg(nb, nub, pin);
                    pin |= (1u << rb);
                }

                int t1 = (ra >= 0 && nua == INF) ? ra : alloc_reg(pin);
                pin |= (1u << t1);
                int t2 = (rb >= 0 && nub == INF) ? rb : ((nus == INF) ? rs : alloc_reg(pin));

                if (ra >= 0) em.vpandn_r(t1, rs, ra);
                else { MemLoc ml = get_node_mem(na); em.vpandn_m(t1, rs, ml.base, ml.disp); }

                if (pb == 0) {
                    if (rb >= 0) em.vpand_r(t2, rs, rb);
                    else { MemLoc ml = get_node_mem(nb); em.vpand_m(t2, rs, ml.base, ml.disp); }
                } else {
                    em.vpandn_r(t2, rb, rs);
                }

                em.vpor_r(t1, t1, t2);
                rd = t1;
                if (t2 != rs && t2 != rb) free_reg_mask |= (uint16_t)(1u << t2);

                finish_input_use(ns, nus);
                finish_input_use(na, nua);
                finish_input_use(nb, nub);

                if (reg_node[rd] >= 0) set_nreg(reg_node[rd], -1);
                free_reg_mask &= (uint16_t)~(1u << rd);
                reg_node[rd] = dst_nid;
                reg_next[rd] = dst_nu;
                reg_dirty[rd] = (dst_nu < INF);
                set_nreg(dst_nid, (int8_t)rd);
            }

            if (min_head[i] != -1) {
                em.vmovdqa_store(0, cc.off_min + min_head[i] * 32, rd);
            }

            if (ff_head[i] != -1 || out_head[i] != -1) {
                int inv_reg = -1;
                auto get_inv_reg = [&]() -> int {
                    if (inv_reg < 0) {
                        inv_reg = alloc_reg(1u << rd);
                        em.vpxor_m(inv_reg, rd, 0, cc.off_const1);
                    }
                    return inv_reg;
                };
                for (int f = ff_head[i]; f != -1; f = ff_nxt_link[f]) {
                    int rstore = (dag.d_lit[f] & 1u) ? get_inv_reg() : rd;
                    em.vmovdqa_store(7, get_ff_off(f), rstore);
                }
                for (int j = out_head[i]; j != -1; j = out_nxt_link[j]) {
                    int rstore = (dag.o_lit[j] & 1u) ? get_inv_reg() : rd;
                    em.vmovdqa_store(0, cc.off_out + j * 32, rstore);
                }
                if (inv_reg >= 0) free_reg_mask |= (uint16_t)(1u << inv_reg);
            }

            if (is_cold[i]) {
                MemLoc ml = get_node_mem(dst_nid);
                em.vmovdqa_store(ml.base, ml.disp, rd);
                set_in_mem(dst_nid);
                reg_dirty[rd] = false;
                if (dst_nu == INF || dst_nu - i > 32) {
                    set_nreg(dst_nid, -1);
                    reg_node[rd] = -1;
                    reg_next[rd] = INF;
                    free_reg_mask |= (uint16_t)(1u << rd);
                }
            } else if (dst_nu == INF) {
                set_nreg(dst_nid, -1);
                reg_node[rd] = -1;
                reg_next[rd] = INF;
                reg_dirty[rd] = false;
                free_reg_mask |= (uint16_t)(1u << rd);
            }
        }

        if (job.emit_non_gate_tail) {
            for (int f : non_gate_ff) {
                uint32_t l = dag.d_lit[f];
                int nid = (int)(l >> 1);
                int inv = (int)(l & 1u);
                if (nid == 0) em.vmovdqa_load(0, 0, inv ? cc.off_const1 : cc.off_const0);
                else {
                    MemLoc ml = get_node_mem(nid);
                    em.vmovdqa_load(0, ml.base, ml.disp);
                    if (inv) em.vpxor_m(0, 0, 0, cc.off_const1);
                }
                em.vmovdqa_store(7, get_ff_off(f), 0);
            }
            for (int j : non_gate_out) {
                uint32_t l = dag.o_lit[j];
                int nid = (int)(l >> 1);
                int inv = (int)(l & 1u);
                if (nid == 0) em.vmovdqa_load(0, 0, inv ? cc.off_const1 : cc.off_const0);
                else {
                    MemLoc ml = get_node_mem(nid);
                    em.vmovdqa_load(0, ml.base, ml.disp);
                    if (inv) em.vpxor_m(0, 0, 0, cc.off_const1);
                }
                em.vmovdqa_store(0, cc.off_out + j * 32, 0);
            }
        }
        em.emit_epilogue();
    };

    const int n_jobs = (int)jobs.size();
    bool do_parallel = (G >= 24000 && n_jobs >= 2 && n_jobs <= 16);
    if (do_parallel) {
        cc.code_bufs.resize(n_jobs);
        std::vector<CompiledCircuit::JitFn> job_fns(n_jobs, nullptr);
        std::vector<size_t> job_sizes(n_jobs, 0);
        int ok_all = 1;
        #pragma omp parallel for schedule(dynamic, 1) num_threads(std::min(8, n_jobs)) reduction(&&:ok_all)
        for (int ji = 0; ji < n_jobs; ji++) {
            const auto& job = jobs[ji];
            size_t cap = (size_t)(job.g1 - job.g0) * 32 + (job.emit_non_gate_tail ? (size_t)(F + O) * 24 : 0) + 65536;
            if (!cc.code_bufs[ji].allocate(cap)) { ok_all = 0; continue; }
            RawEmitter em{ cc.code_bufs[ji].ptr, cc.code_bufs[ji].ptr };
            emit_job(job, em);
            size_t used = em.pos();
            cc.code_bufs[ji].make_executable(used);
            job_fns[ji] = reinterpret_cast<CompiledCircuit::JitFn>(cc.code_bufs[ji].ptr);
            job_sizes[ji] = used;
        }
        if (!ok_all) return CompiledCircuit{};
        for (int ji = 0; ji < n_jobs; ji++) {
            cc.stage_chunks[jobs[ji].stage_id].push_back(job_fns[ji]);
            cc.total_code_bytes += job_sizes[ji];
        }
    } else {
        cc.code_bufs.resize(1);
        size_t max_code_cap = (size_t)G * 32 + (size_t)(F + O + num_mins) * 24 + (size_t)n_jobs * 512 + 65536;
        if (!cc.code_bufs[0].allocate(max_code_cap)) return CompiledCircuit{};
        RawEmitter em{ cc.code_bufs[0].ptr, cc.code_bufs[0].ptr };
        std::vector<size_t> job_offs(n_jobs, 0);
        for (int ji = 0; ji < n_jobs; ji++) {
            while ((em.pos() & 15) != 0) em.u8(0x90);
            job_offs[ji] = em.pos();
            emit_job(jobs[ji], em);
        }
        cc.total_code_bytes = em.pos();
        cc.code_bufs[0].make_executable(cc.total_code_bytes);
        for (int ji = 0; ji < n_jobs; ji++) {
            cc.stage_chunks[jobs[ji].stage_id].push_back(
                reinterpret_cast<CompiledCircuit::JitFn>(cc.code_bufs[0].ptr + job_offs[ji]));
        }
    }

    cc.valid = true;
    cc.mout_phys_slot = std::move(mout_phys_slot);
    cc.mout_direct_ff = std::move(mout_direct_ff);
    cc.min_slot_for_idx = std::move(min_slot_for_idx);
    cc.pure_xor_outs = std::move(dag.pure_xor_outs);
    for (auto& px : cc.pure_xor_outs) {
        px.pi_disp.clear(); px.pi_disp.reserve(px.pi_idx.size());
        for (int pi : px.pi_idx) px.pi_disp.push_back(cc.off_pi + pi * 32);
        px.ff_disp.clear(); px.ff_disp.reserve(px.ff_idx.size());
        for (int f : px.ff_idx) px.ff_disp.push_back(get_ff_off(f));
        std::sort(px.ff_disp.begin(), px.ff_disp.end());
    }
    return cc;
}

// Unified Single-Function JIT for Array Multiplier Circuits (inline JIT subroutines + straight-line taps + scalar glue)
static CompiledCircuit compile_unified_mult_jit(SimplifiedDAG& dag) {
    const int I = dag.I, F = dag.F, O = dag.O;
    const int num_mouts = dag.num_mouts;
    const int mout_base = 1 + I + F;
    const int first_gate = dag.first_gate_node;
    const int G = (int)dag.gates.size();
    const int total_nodes = first_gate + G;
    const int num_stages = (int)dag.stage_macros.size();
    const int INF = std::numeric_limits<int>::max();

    int max_W = 0;
    bool has_W[33] = {};
    for (const auto& m : dag.macros) {
        if (m.kind == 0 && m.W <= 32) { has_W[m.W] = true; if (m.W > max_W) max_W = m.W; }
    }

    std::vector<int> gate_step(G, 0);
    std::vector<int> macro_step(dag.macros.size(), -1);
    int total_steps = 0;
    for (int s = 0; s < num_stages; s++) {
        for (int i = dag.stage_g_start[s]; i < dag.stage_g_start[s + 1]; i++) gate_step[i] = total_steps++;
        for (int mid : dag.stage_macros[s]) macro_step[mid] = total_steps++;
    }
    const int final_step = total_steps++;

    std::vector<int> last_use_step(total_nodes, -1);
    std::unique_ptr<int[]> next_use_in_up(new int[std::max<size_t>(1, (size_t)G * 3)]);
    int* next_use_in = next_use_in_up.get();
    std::vector<int> next_seen(total_nodes, INF);

    std::vector<int> ff_head(G, -1), ff_nxt_link(F, -1);
    std::vector<int> out_head(G, -1), out_nxt_link(O, -1);
    std::vector<int> non_gate_ff, non_gate_out;
    for (int f = 0; f < F; f++) {
        if (!dag.ff_skip_store.empty() && dag.ff_skip_store[f]) continue;
        int nid = (int)(dag.d_lit[f] >> 1);
        if (nid >= first_gate) { int gi = nid - first_gate; ff_nxt_link[f] = ff_head[gi]; ff_head[gi] = f; }
        else non_gate_ff.push_back(f);
    }
    for (int j = 0; j < O; j++) {
        if (!dag.o_skip_store.empty() && dag.o_skip_store[j]) continue;
        int nid = (int)(dag.o_lit[j] >> 1);
        if (nid >= first_gate) { int gi = nid - first_gate; out_nxt_link[j] = out_head[gi]; out_head[gi] = j; }
        else non_gate_out.push_back(j);
    }

    std::vector<int> gate_last_macro_step(G, -1);
    std::vector<int> mout_last_step(num_mouts, -1);
    std::vector<int> mout_ff_cnt(num_mouts, 0), mout_first_ff(num_mouts, -1);
    std::vector<uint8_t> mout_has_non_direct(num_mouts, 0);

    for (int s = 0; s < num_stages; s++) {
        for (int mid : dag.stage_macros[s]) {
            int st = macro_step[mid];
            int W = dag.macros[mid].W;
            int bases[2] = { dag.macro_inA_base[mid], dag.macro_inB_base[mid] };
            for (int ab = 0; ab < 2; ab++) {
                for (int k = 0; k < W; k++) {
                    int nid = (int)(dag.min_lits[bases[ab] + k] >> 1);
                    if (st > last_use_step[nid]) last_use_step[nid] = st;
                    if (nid >= first_gate) {
                        int gi = nid - first_gate;
                        if (st > gate_last_macro_step[gi]) gate_last_macro_step[gi] = st;
                    } else if (nid >= mout_base) {
                        int mo = nid - mout_base;
                        if (st > mout_last_step[mo]) mout_last_step[mo] = st;
                        mout_has_non_direct[mo] = 1;
                    }
                }
            }
        }
    }

    for (int i = G - 1; i >= 0; i--) {
        const SimpGate& g = dag.gates[i];
        int n_in = (g.op == 2) ? 3 : 2;
        uint32_t ls[3] = { g.l0, g.l1, g.l2 };
        int st = gate_step[i];
        for (int p = n_in - 1; p >= 0; p--) {
            int nid = (int)(ls[p] >> 1);
            next_use_in[(size_t)i * 3 + p] = next_seen[nid];
            if (st > last_use_step[nid]) last_use_step[nid] = st;
            if (nid >= mout_base && nid < first_gate) {
                int mo = nid - mout_base;
                if (st > mout_last_step[mo]) mout_last_step[mo] = st;
                mout_has_non_direct[mo] = 1;
            }
            next_seen[nid] = i;
        }
    }
    for (int j : non_gate_out) {
        int nid = (int)(dag.o_lit[j] >> 1);
        if (nid >= mout_base && nid < first_gate) {
            int mo = nid - mout_base;
            mout_last_step[mo] = final_step;
            mout_has_non_direct[mo] = 1;
        }
    }
    for (int f : non_gate_ff) {
        uint32_t l = dag.d_lit[f];
        int nid = (int)(l >> 1);
        if (nid >= mout_base && nid < first_gate) {
            int mo = nid - mout_base;
            if (l & 1u) { mout_last_step[mo] = final_step; mout_has_non_direct[mo] = 1; }
            else { mout_ff_cnt[mo]++; mout_first_ff[mo] = f; }
        }
    }

    std::vector<int32_t> mout_direct_ff(num_mouts, -1);
    for (int mo = 0; mo < num_mouts; mo++) {
        if (!mout_has_non_direct[mo] && mout_ff_cnt[mo] == 1) mout_direct_ff[mo] = mout_first_ff[mo];
        else if (mout_ff_cnt[mo] > 0) mout_last_step[mo] = final_step;
    }
    std::vector<int> fng;
    fng.reserve(non_gate_ff.size());
    for (int f : non_gate_ff) {
        int nid = (int)(dag.d_lit[f] >> 1);
        if (nid >= mout_base && nid < first_gate && mout_direct_ff[nid - mout_base] == f) continue;
        fng.push_back(f);
    }
    non_gate_ff.swap(fng);

    // LIFO stack mout slot allocation (O(1), keeps short-lived taps L1d/L2 hot!)
    std::vector<int32_t> mout_phys_slot(num_mouts, -1);
    std::vector<int> die_head(final_step + 1, -1), die_nxt(num_mouts, -1);
    for (int mo = 0; mo < num_mouts; mo++) {
        int ls = mout_last_step[mo];
        if (ls >= 0 && mout_direct_ff[mo] < 0) { die_nxt[mo] = die_head[ls]; die_head[ls] = mo; }
    }
    std::vector<int32_t> free_mout;
    free_mout.reserve(num_mouts);
    int next_mout_bump = 0;
    for (int s = 0; s < num_stages; s++) {
        for (int i = dag.stage_g_start[s]; i < dag.stage_g_start[s + 1]; i++) {
            for (int mo = die_head[gate_step[i]]; mo != -1; mo = die_nxt[mo])
                if (mout_phys_slot[mo] >= 0) free_mout.push_back(mout_phys_slot[mo]);
        }
        for (int mid : dag.stage_macros[s]) {
            for (const auto& tp : dag.macros[mid].taps) {
                int mo = tp.mout_idx;
                if (mout_direct_ff[mo] >= 0 || mout_last_step[mo] < 0) continue;
                int32_t sl;
                if (!free_mout.empty()) { sl = free_mout.back(); free_mout.pop_back(); }
                else sl = next_mout_bump++;
                mout_phys_slot[mo] = sl;
            }
            for (int mo = die_head[macro_step[mid]]; mo != -1; mo = die_nxt[mo])
                if (mout_phys_slot[mo] >= 0) free_mout.push_back(mout_phys_slot[mo]);
        }
    }
    int peak_mout_slots = next_mout_bump;

    // Pre-assign cold slots for scalar gates crossing any macro or long-lived (> 2048 steps)
    std::vector<uint8_t> is_cold(G, 0);
    std::vector<int32_t> cold_slot(G, -1);
    std::vector<int> cold_die_head(final_step + 1, -1), cold_die_nxt(G, -1), hot_die_cnt(G + 1, 0);
    std::vector<int32_t> cold_free;
    cold_free.reserve(G / 8 + 64);
    int cur_hot = 0, max_hot = 0, next_cold_bump = 0;
    for (int s = 0; s < num_stages; s++) {
        int g0 = dag.stage_g_start[s], g1 = dag.stage_g_start[s + 1];
        int s_end = (g1 > g0) ? gate_step[g1 - 1] : -1;
        for (int i = g0; i < g1; i++) {
            int st = gate_step[i], lus = last_use_step[first_gate + i];
            if (lus > st) {
                if (lus > s_end || gate_last_macro_step[i] >= 0 || (lus - st > 2048)) {
                    is_cold[i] = 1;
                    int32_t sl;
                    if (!cold_free.empty()) { sl = cold_free.back(); cold_free.pop_back(); }
                    else sl = next_cold_bump++;
                    cold_slot[i] = sl;
                    cold_die_nxt[i] = cold_die_head[lus];
                    cold_die_head[lus] = i;
                } else {
                    cur_hot++;
                    if (cur_hot > max_hot) max_hot = cur_hot;
                    hot_die_cnt[i + (lus - st)]++;
                }
            }
            cur_hot -= hot_die_cnt[i];
            for (int x = cold_die_head[st]; x != -1; x = cold_die_nxt[x]) cold_free.push_back(cold_slot[x]);
        }
        for (int mid : dag.stage_macros[s]) {
            for (int x = cold_die_head[macro_step[mid]]; x != -1; x = cold_die_nxt[x]) cold_free.push_back(cold_slot[x]);
        }
    }
    int max_hot_slots = std::max(96, max_hot + 64);
    int max_cold_slots = std::max(1, next_cold_bump + 16);

    CompiledCircuit cc;
    int32_t cur_off = 0;
    cc.off_const0 = cur_off; cur_off += 32;
    cc.off_const1 = cur_off; cur_off += 32;
    const int32_t off_mscratch = cur_off;
    cur_off += (4 * max_W + 8) * 32;
    cc.off_pi   = cur_off; cur_off += std::max(1, I) * 32;
    cc.off_out  = cur_off; cur_off += std::max(1, O) * 32;
    cc.off_mout = (cur_off + 63) & ~63;
    cur_off = cc.off_mout + peak_mout_slots * 32;
    cc.off_hot  = cur_off; cur_off += max_hot_slots * 32;
    cc.off_cold = cur_off; cur_off += max_cold_slots * 32;
    cc.state_bytes = (size_t)cur_off + 64;

    int total_taps = 0, total_rows = 0;
    for (const auto& m : dag.macros) { total_taps += (int)m.taps.size(); total_rows += m.W; }
    size_t cap = (size_t)G * 40 + (size_t)total_taps * 36 + (size_t)total_rows * 48 + (size_t)(F + O) * 32 + 262144;
    cc.code_bufs.resize(1);
    if (!cc.code_bufs[0].allocate(cap)) return CompiledCircuit{};
    RawEmitter em{ cc.code_bufs[0].ptr, cc.code_bufs[0].ptr };

    auto emit_call = [&](size_t target_off) {
        em.u8(0xE8);
        em.i32((int32_t)((int64_t)target_off - (int64_t)(em.pos() + 4)));
    };
    auto emit_ret = [&]() { em.u8(0xC3); };

    // Dedicate rcx(1), rdx(2), rbx(3) as disp8 base pointers into mscratch (covers 768 bytes = ALL of W=8 scratch!)
    int32_t ms_base_off[3] = { off_mscratch + 128, off_mscratch + 128 + 256, off_mscratch + 128 + 512 };
    const int ms_regs[3] = { 1, 2, 3 };
    struct MemLoc { int base; int32_t disp; };
    auto get_ms = [&](int32_t off) -> MemLoc {
        for (int i = 0; i < 3; i++) {
            int32_t d = off - ms_base_off[i];
            if (d >= -128 && d <= 127) return { ms_regs[i], d };
        }
        return { 0, off };
    };

    size_t fn_row0[33] = {}, fn_row_odd[33] = {}, fn_row_even[33] = {};
    for (int W : {8, 16, 32}) if (has_W[W]) {
        const int reg_A_cnt = (W == 8) ? 8 : 10;
        const int reg_A_base = (W == 8) ? 8 : 6;
        const int32_t row0_off = off_mscratch;
        const int32_t row1_off = row0_off + (W + 1) * 32;
        const int32_t cout_off = row1_off + (W + 1) * 32;
        const int32_t A_off    = cout_off + W * 32;

        while (em.pos() & 15) em.u8(0x90);
        fn_row0[W] = em.pos();
        for (int k = 0; k < W; k++) {
            if (k < reg_A_cnt) em.vpand_r(2, 0, reg_A_base + k);
            else { MemLoc ma = get_ms(A_off + (k - reg_A_cnt) * 32); em.vpand_m(2, 0, ma.base, ma.disp); }
            MemLoc mr = get_ms(row0_off + k * 32);
            em.vmovdqa_store(mr.base, mr.disp, 2);
        }
        em.vpxor_r(2, 2, 2);
        { MemLoc mr = get_ms(row0_off + W * 32); em.vmovdqa_store(mr.base, mr.disp, 2); }
        emit_ret();

        for (int par = 0; par < 2; par++) {
            while (em.pos() & 15) em.u8(0x90);
            if (par == 0) fn_row_odd[W] = em.pos();
            else fn_row_even[W] = em.pos();
            int32_t prev_off = (par == 0) ? row0_off : row1_off;
            int32_t cur_off_r = (par == 0) ? row1_off : row0_off;
            if (0 < reg_A_cnt) em.vpand_r(2, 0, reg_A_base);
            else { MemLoc ma = get_ms(A_off); em.vpand_m(2, 0, ma.base, ma.disp); }
            { MemLoc mp = get_ms(prev_off + 32); em.vmovdqa_load(3, mp.base, mp.disp); }
            em.vpxor_r(4, 3, 2);
            em.vpand_r(1, 3, 2);
            { MemLoc mc = get_ms(cur_off_r); em.vmovdqa_store(mc.base, mc.disp, 4); }
            { MemLoc mco = get_ms(cout_off); em.vmovdqa_store(mco.base, mco.disp, 1); }
            for (int k = 1; k < W; k++) {
                if (k < reg_A_cnt) em.vpand_r(2, 0, reg_A_base + k);
                else { MemLoc ma = get_ms(A_off + (k - reg_A_cnt) * 32); em.vpand_m(2, 0, ma.base, ma.disp); }
                { MemLoc mp = get_ms(prev_off + (k + 1) * 32); em.vmovdqa_load(3, mp.base, mp.disp); }
                em.vpxor_r(4, 3, 2);
                em.vpand_r(5, 3, 2);
                em.vpxor_r(3, 4, 1);
                em.vpand_r(4, 4, 1);
                { MemLoc mc = get_ms(cur_off_r + k * 32); em.vmovdqa_store(mc.base, mc.disp, 3); }
                em.vpor_r(1, 5, 4);
                { MemLoc mco = get_ms(cout_off + k * 32); em.vmovdqa_store(mco.base, mco.disp, 1); }
            }
            { MemLoc mc = get_ms(cur_off_r + W * 32); em.vmovdqa_store(mc.base, mc.disp, 1); }
            emit_ret();
        }
    }

    while (em.pos() & 15) em.u8(0x90);
    size_t main_off = em.pos();
    em.emit_prologue(cc.off_hot);
    for (int i = 0; i < 3; i++) em.lea_rax_disp32(ms_regs[i], ms_base_off[i]);
    static const int hot_bases_sub[8] = { 5, 8, 9, 10, 11, 13, 14, 15 };
    for (int k = 0; k < 8; k++) em.lea_rax_disp32(hot_bases_sub[k], cc.off_hot + 128 + k * 256);

    auto get_hot_mem = [&](int32_t slot) -> MemLoc {
        return (slot < 64) ? MemLoc{ hot_bases_sub[slot >> 3], ((slot & 7) - 4) * 32 } : MemLoc{ 0, cc.off_hot + slot * 32 };
    };

    std::vector<int32_t> local_slot(G, -1);
    std::vector<int8_t> local_reg(G, -1);
    std::vector<uint8_t> local_in_mem(G, 0);
    int hot_words = (max_hot_slots + 63) >> 6;
    std::vector<uint64_t> hot_free(hot_words, ~0ULL);
    auto alloc_hot = [&]() -> int32_t {
        for (int w = 0; w < hot_words; w++) {
            uint64_t m = hot_free[w];
            if (m) { int b = __builtin_ctzll(m); hot_free[w] = m & (m - 1); return (w << 6) | b; }
        }
        return 0;
    };
    auto free_hot = [&](int32_t s) { hot_free[s >> 6] |= (1ULL << (s & 63)); };

    int reg_node[16], reg_next[16];
    bool reg_dirty[16];
    uint16_t free_reg_mask = 0xFFFFu;
    auto reset_regs = [&]() {
        for (int r = 0; r < 16; r++) { reg_node[r] = -1; reg_next[r] = INF; reg_dirty[r] = false; }
        free_reg_mask = 0xFFFFu;
    };
    reset_regs();

    auto get_nreg = [&](int nid) -> int {
        if (nid >= first_gate) return local_reg[nid - first_gate];
        for (int r = 0; r < 16; r++) if (reg_node[r] == nid) return r;
        return -1;
    };
    auto set_nreg = [&](int nid, int8_t r) { if (nid >= first_gate) local_reg[nid - first_gate] = r; };
    auto is_in_mem = [&](int nid) -> bool { return (nid >= first_gate) ? (local_in_mem[nid - first_gate] != 0) : true; };
    auto set_in_mem = [&](int nid) { if (nid >= first_gate) local_in_mem[nid - first_gate] = 1; };
    auto get_node_mem = [&](int nid) -> MemLoc {
        if (nid == 0) return { 0, cc.off_const0 };
        if (nid <= I) return { 0, cc.off_pi + (nid - 1) * 32 };
        if (nid < mout_base) return { 6, (nid - 1 - I) * 32 };
        if (nid < first_gate) return { 0, cc.off_mout + mout_phys_slot[nid - mout_base] * 32 };
        int gi = nid - first_gate;
        if (is_cold[gi]) return { 0, cc.off_cold + cold_slot[gi] * 32 };
        return get_hot_mem(local_slot[gi]);
    };
    auto ensure_hot_slot = [&](int nid) {
        int gi = nid - first_gate;
        if (!is_cold[gi] && local_slot[gi] < 0) local_slot[gi] = alloc_hot();
    };
    auto spill_reg = [&](int r) {
        int nid = reg_node[r];
        if (nid < 0) return;
        if (reg_dirty[r] && reg_next[r] < INF && !is_in_mem(nid)) {
            ensure_hot_slot(nid);
            MemLoc ml = get_node_mem(nid);
            em.vmovdqa_store(ml.base, ml.disp, r);
            set_in_mem(nid);
        }
        set_nreg(nid, -1);
        reg_node[r] = -1; reg_next[r] = INF; reg_dirty[r] = false;
        free_reg_mask |= (uint16_t)(1u << r);
    };
    auto alloc_reg = [&](uint32_t pin) -> int {
        uint32_t av = free_reg_mask & ~pin;
        if (av) { int r = __builtin_ctz(av); free_reg_mask &= (uint16_t)~(1u << r); return r; }
        int best = -1, bnu = -1; bool bd = true;
        for (int r = 0; r < 16; r++) {
            if (pin & (1u << r)) continue;
            int nu = reg_next[r]; bool d = reg_dirty[r];
            if (best < 0 || nu > bnu || (nu == bnu && !d && bd)) { best = r; bnu = nu; bd = d; }
        }
        spill_reg(best);
        free_reg_mask &= (uint16_t)~(1u << best);
        return best;
    };
    auto load_into_reg = [&](int nid, int nu, uint32_t pin) -> int {
        int r = get_nreg(nid);
        if (r >= 0) return r;
        r = alloc_reg(pin);
        MemLoc ml = get_node_mem(nid);
        em.vmovdqa_load(r, ml.base, ml.disp);
        reg_node[r] = nid; reg_next[r] = nu; reg_dirty[r] = false;
        set_nreg(nid, (int8_t)r);
        return r;
    };
    auto finish_input_use = [&](int nid, int nu) {
        int r = get_nreg(nid);
        if (r >= 0) {
            reg_next[r] = nu;
            if (nu == INF) { set_nreg(nid, -1); reg_node[r] = -1; reg_dirty[r] = false; free_reg_mask |= (uint16_t)(1u << r); }
        }
        if (nu == INF && nid >= first_gate) {
            int gi = nid - first_gate;
            if (!is_cold[gi] && local_slot[gi] >= 0) { free_hot(local_slot[gi]); local_slot[gi] = -1; }
        }
    };
    auto emit_binop = [&](int cur_i, int binop, int na, int nu_a, int nb, int nu_b, int dst_nid, int dst_nu) -> int {
        int ra = get_nreg(na), rb = get_nreg(nb);
        if (binop != 3 && ra < 0 && rb >= 0) { std::swap(na, nb); std::swap(nu_a, nu_b); std::swap(ra, rb); }
        uint32_t pin = 0;
        if (rb >= 0) pin |= (1u << rb);
        if (ra < 0) ra = load_into_reg(na, nu_a, pin);
        pin |= (1u << ra);
        bool um = (rb < 0);
        if (um && nu_b < INF) {
            if (free_reg_mask & ~pin) {
                if (nu_b - cur_i <= 64) { rb = load_into_reg(nb, nu_b, pin); um = false; pin |= (1u << rb); }
            } else if (nu_b - cur_i <= 16) {
                int mnu = -1;
                for (int r = 0; r < 16; r++) if (!(pin & (1u << r)) && reg_next[r] > mnu) mnu = reg_next[r];
                if (nu_b < mnu) { rb = load_into_reg(nb, nu_b, pin); um = false; pin |= (1u << rb); }
            }
        }
        int rd = (nu_a == INF && (na != nb || nu_b == INF)) ? ra : ((!um && nu_b == INF) ? rb : alloc_reg(pin));
        static const uint8_t opcodes[4] = { 0xDB, 0xEB, 0xEF, 0xDF };
        if (!um) em.vex_rrr(opcodes[binop], rd, ra, rb);
        else { MemLoc ml = get_node_mem(nb); em.vex_rrm(opcodes[binop], rd, ra, ml.base, ml.disp); }
        if (na == nb) finish_input_use(na, std::min(nu_a, nu_b));
        else { finish_input_use(na, nu_a); finish_input_use(nb, nu_b); }
        if (reg_node[rd] >= 0) set_nreg(reg_node[rd], -1);
        free_reg_mask &= (uint16_t)~(1u << rd);
        reg_node[rd] = dst_nid; reg_next[rd] = dst_nu; reg_dirty[rd] = (dst_nu < INF);
        set_nreg(dst_nid, (int8_t)rd);
        return rd;
    };
    auto load_lit_to_reg = [&](uint32_t lit, int r) {
        int nid = (int)(lit >> 1), inv = (int)(lit & 1u);
        if (nid == 0) em.vmovdqa_load(r, 0, inv ? cc.off_const1 : cc.off_const0);
        else {
            MemLoc ml = get_node_mem(nid);
            em.vmovdqa_load(r, ml.base, ml.disp);
            if (inv) em.vpxor_m(r, r, 0, cc.off_const1);
        }
    };

    for (int s = 0; s < num_stages; s++) {
        int g0 = dag.stage_g_start[s], g1 = dag.stage_g_start[s + 1];
        auto clamp_nu = [&](int nu) -> int { return (nu < g1) ? nu : INF; };
        for (int i = g0; i < g1; i++) {
            const SimpGate& g = dag.gates[i];
            int dst_nid = first_gate + i;
            int dst_nu = clamp_nu((last_use_step[dst_nid] > gate_step[i]) ? next_seen[dst_nid] : INF);
            int rd = -1;
            if (g.op == 0) {
                int n0 = (int)(g.l0 >> 1), n1 = (int)(g.l1 >> 1);
                int p0 = (int)(g.l0 & 1u), p1 = (int)(g.l1 & 1u);
                int nu0 = clamp_nu(next_use_in[(size_t)i * 3]), nu1 = clamp_nu(next_use_in[(size_t)i * 3 + 1]);
                if (!p0 && !p1) rd = emit_binop(i, 0, n0, nu0, n1, nu1, dst_nid, dst_nu);
                else if (p0 && !p1) rd = emit_binop(i, 3, n0, nu0, n1, nu1, dst_nid, dst_nu);
                else rd = emit_binop(i, 3, n1, nu1, n0, nu0, dst_nid, dst_nu);
            } else if (g.op == 3) {
                rd = emit_binop(i, 1, (int)(g.l0 >> 1), clamp_nu(next_use_in[(size_t)i * 3]), (int)(g.l1 >> 1), clamp_nu(next_use_in[(size_t)i * 3 + 1]), dst_nid, dst_nu);
            } else if (g.op == 1) {
                rd = emit_binop(i, 2, (int)(g.l0 >> 1), clamp_nu(next_use_in[(size_t)i * 3]), (int)(g.l1 >> 1), clamp_nu(next_use_in[(size_t)i * 3 + 1]), dst_nid, dst_nu);
            } else {
                int ns = (int)(g.l0 >> 1), na = (int)(g.l1 >> 1), nb = (int)(g.l2 >> 1);
                int pb = (int)(g.l2 & 1u);
                int nus = clamp_nu(next_use_in[(size_t)i * 3]), nua = clamp_nu(next_use_in[(size_t)i * 3 + 1]), nub = clamp_nu(next_use_in[(size_t)i * 3 + 2]);
                int rs = get_nreg(ns), ra = get_nreg(na), rb = get_nreg(nb);
                uint32_t pin = 0;
                if (ra >= 0) pin |= (1u << ra);
                if (rb >= 0) pin |= (1u << rb);
                if (rs < 0) rs = load_into_reg(ns, nus, pin);
                pin |= (1u << rs);
                if (pb && rb < 0) { rb = load_into_reg(nb, nub, pin); pin |= (1u << rb); }
                int t1 = (ra >= 0 && nua == INF) ? ra : alloc_reg(pin);
                pin |= (1u << t1);
                int t2 = (rb >= 0 && nub == INF) ? rb : ((nus == INF) ? rs : alloc_reg(pin));
                if (ra >= 0) em.vpandn_r(t1, rs, ra);
                else { MemLoc ml = get_node_mem(na); em.vpandn_m(t1, rs, ml.base, ml.disp); }
                if (!pb) {
                    if (rb >= 0) em.vpand_r(t2, rs, rb);
                    else { MemLoc ml = get_node_mem(nb); em.vpand_m(t2, rs, ml.base, ml.disp); }
                } else em.vpandn_r(t2, rb, rs);
                em.vpor_r(t1, t1, t2);
                rd = t1;
                if (t2 != rs && t2 != rb) free_reg_mask |= (uint16_t)(1u << t2);
                finish_input_use(ns, nus); finish_input_use(na, nua); finish_input_use(nb, nub);
                if (reg_node[rd] >= 0) set_nreg(reg_node[rd], -1);
                free_reg_mask &= (uint16_t)~(1u << rd);
                reg_node[rd] = dst_nid; reg_next[rd] = dst_nu; reg_dirty[rd] = (dst_nu < INF);
                set_nreg(dst_nid, (int8_t)rd);
            }
            if (ff_head[i] != -1 || out_head[i] != -1) {
                int ir = -1;
                auto gir = [&]() { if (ir < 0) { ir = alloc_reg(1u << rd); em.vpxor_m(ir, rd, 0, cc.off_const1); } return ir; };
                for (int f = ff_head[i]; f != -1; f = ff_nxt_link[f]) em.vmovdqa_store(7, f * 32, (dag.d_lit[f] & 1u) ? gir() : rd);
                for (int j = out_head[i]; j != -1; j = out_nxt_link[j]) em.vmovdqa_store(0, cc.off_out + j * 32, (dag.o_lit[j] & 1u) ? gir() : rd);
                if (ir >= 0) free_reg_mask |= (uint16_t)(1u << ir);
            }
            if (is_cold[i]) {
                MemLoc ml = get_node_mem(dst_nid);
                em.vmovdqa_store(ml.base, ml.disp, rd);
                set_in_mem(dst_nid);
                reg_dirty[rd] = false;
                if (dst_nu == INF || dst_nu - i > 32) {
                    set_nreg(dst_nid, -1); reg_node[rd] = -1; reg_next[rd] = INF; free_reg_mask |= (uint16_t)(1u << rd);
                }
            } else if (dst_nu == INF) {
                set_nreg(dst_nid, -1); reg_node[rd] = -1; reg_next[rd] = INF; reg_dirty[rd] = false; free_reg_mask |= (uint16_t)(1u << rd);
            }
        }

        if (!dag.stage_macros[s].empty()) {
            for (int r = 0; r < 16; r++) if (reg_node[r] >= 0) set_nreg(reg_node[r], -1);
            reset_regs();

            for (int mid : dag.stage_macros[s]) {
                const auto& m = dag.macros[mid];
                const int W = m.W;
                const int reg_A_cnt = (W == 8) ? 8 : 10;
                const int reg_A_base = (W == 8) ? 8 : 6;
                const int32_t row0_off = off_mscratch;
                const int32_t row1_off = row0_off + (W + 1) * 32;
                const int32_t cout_off = row1_off + (W + 1) * 32;
                const int32_t A_off    = cout_off + W * 32;
                const int bA = dag.macro_inA_base[mid], bB = dag.macro_inB_base[mid];

                for (int k = 0; k < W; k++) {
                    if (k < reg_A_cnt) load_lit_to_reg(dag.min_lits[bA + k], reg_A_base + k);
                    else {
                        load_lit_to_reg(dag.min_lits[bA + k], 2);
                        MemLoc ma = get_ms(A_off + (k - reg_A_cnt) * 32);
                        em.vmovdqa_store(ma.base, ma.disp, 2);
                    }
                }

                // Row 0
                load_lit_to_reg(dag.min_lits[bB + 0], 0);
                emit_call(fn_row0[W]);
                for (int ti = m.row_tap_start[0]; ti < m.row_tap_start[1]; ti++) {
                    const auto& tp = m.taps[ti];
                    int mo = tp.mout_idx, db = 0; int32_t dd = 0;
                    if (mout_direct_ff[mo] >= 0) { db = 7; dd = mout_direct_ff[mo] * 32; }
                    else if (mout_phys_slot[mo] >= 0) { db = 0; dd = cc.off_mout + mout_phys_slot[mo] * 32; }
                    else continue;
                    MemLoc mr = get_ms(row0_off + tp.bit * 32);
                    em.vmovdqa_load(2, mr.base, mr.disp);
                    em.vmovdqa_store(db, dd, 2);
                }

                // Rows 1..W-1 (taps sorted by bit -> reuse cur[k] in ymm3 and pp[r][k] in ymm4 within same k!)
                for (int r = 1; r < W; r++) {
                    load_lit_to_reg(dag.min_lits[bB + r], 0);
                    emit_call((r & 1) ? fn_row_odd[W] : fn_row_even[W]);
                    int32_t prev_off = (r & 1) ? row0_off : row1_off;
                    int32_t cur_off_r = (r & 1) ? row1_off : row0_off;
                    int cur_in_r3 = -1, pp_in_r4 = -1;
                    for (int ti = m.row_tap_start[r]; ti < m.row_tap_start[r + 1]; ti++) {
                        const auto& tp = m.taps[ti];
                        int mo = tp.mout_idx, db = 0; int32_t dd = 0;
                        if (mout_direct_ff[mo] >= 0) { db = 7; dd = mout_direct_ff[mo] * 32; }
                        else if (mout_phys_slot[mo] >= 0) { db = 0; dd = cc.off_mout + mout_phys_slot[mo] * 32; }
                        else continue;
                        int k = tp.bit;
                        if (tp.kind == 0) { // PP
                            if (k < reg_A_cnt) em.vpand_r(4, 0, reg_A_base + k);
                            else { MemLoc ma = get_ms(A_off + (k - reg_A_cnt) * 32); em.vpand_m(4, 0, ma.base, ma.disp); }
                            pp_in_r4 = k;
                            em.vmovdqa_store(db, dd, 4);
                        } else if (tp.kind == 1) { // SUM
                            MemLoc mc = get_ms(cur_off_r + k * 32);
                            em.vmovdqa_load(3, mc.base, mc.disp);
                            cur_in_r3 = k;
                            em.vmovdqa_store(db, dd, 3);
                        } else if (tp.kind == 2) { // COUT
                            MemLoc mco = get_ms(cout_off + k * 32);
                            em.vmovdqa_load(2, mco.base, mco.disp);
                            em.vmovdqa_store(db, dd, 2);
                        } else if (tp.kind == 3) { // X1 = cur[k] ^ cout[k-1]
                            if (cur_in_r3 != k) { MemLoc mc = get_ms(cur_off_r + k * 32); em.vmovdqa_load(3, mc.base, mc.disp); cur_in_r3 = k; }
                            MemLoc mco = get_ms(cout_off + (k - 1) * 32);
                            em.vpxor_m(2, 3, mco.base, mco.disp);
                            em.vmovdqa_store(db, dd, 2);
                        } else if (tp.kind == 4) { // C1 = pp & prev[k+1]
                            if (pp_in_r4 != k) {
                                if (k < reg_A_cnt) em.vpand_r(4, 0, reg_A_base + k);
                                else { MemLoc ma = get_ms(A_off + (k - reg_A_cnt) * 32); em.vpand_m(4, 0, ma.base, ma.disp); }
                                pp_in_r4 = k;
                            }
                            MemLoc mp = get_ms(prev_off + (k + 1) * 32);
                            em.vpand_m(2, 4, mp.base, mp.disp);
                            em.vmovdqa_store(db, dd, 2);
                        } else { // C2 = (~cur[k]) & cout[k-1]
                            if (cur_in_r3 != k) { MemLoc mc = get_ms(cur_off_r + k * 32); em.vmovdqa_load(3, mc.base, mc.disp); cur_in_r3 = k; }
                            MemLoc mco = get_ms(cout_off + (k - 1) * 32);
                            em.vpandn_m(2, 3, mco.base, mco.disp);
                            em.vmovdqa_store(db, dd, 2);
                        }
                    }
                }
            }
        }
    }

    for (int f : non_gate_ff) {
        load_lit_to_reg(dag.d_lit[f], 0);
        em.vmovdqa_store(7, f * 32, 0);
    }
    for (int j : non_gate_out) {
        load_lit_to_reg(dag.o_lit[j], 0);
        em.vmovdqa_store(0, cc.off_out + j * 32, 0);
    }
    em.emit_epilogue();

    cc.total_code_bytes = em.pos();
    cc.code_bufs[0].make_executable(cc.total_code_bytes);
    cc.stage_chunks.resize(1);
    cc.stage_chunks[0].push_back(reinterpret_cast<CompiledCircuit::JitFn>(cc.code_bufs[0].ptr + main_off));
    cc.valid = true;
    cc.pure_xor_outs = std::move(dag.pure_xor_outs);
    for (auto& px : cc.pure_xor_outs) {
        px.pi_disp.clear(); px.pi_disp.reserve(px.pi_idx.size());
        for (int pi : px.pi_idx) px.pi_disp.push_back(cc.off_pi + pi * 32);
        px.ff_disp.clear(); px.ff_disp.reserve(px.ff_idx.size());
        for (int f : px.ff_idx) px.ff_disp.push_back(f * 32);
        std::sort(px.ff_disp.begin(), px.ff_disp.end());
    }
    return cc;
}

struct AlignedBuf {
    uint8_t* ptr = nullptr;
    AlignedBuf() = default;
    explicit AlignedBuf(size_t bytes) {
        size_t sz = (bytes + 63) & ~size_t(63);
#ifdef _WIN32
        ptr = (uint8_t*)_aligned_malloc(sz, 64);
#else
        ptr = (uint8_t*)std::aligned_alloc(64, sz);
#endif
        if (ptr) std::memset(ptr, 0, sz);
    }
    ~AlignedBuf() {
#ifdef _WIN32
        if (ptr) _aligned_free(ptr);
#else
        if (ptr) std::free(ptr);
#endif
    }
    AlignedBuf(const AlignedBuf&) = delete;
    AlignedBuf& operator=(const AlignedBuf&) = delete;
};

struct RawAlignedBuf {
    uint8_t* ptr = nullptr;
    RawAlignedBuf() = default;
    explicit RawAlignedBuf(size_t bytes) {
        size_t sz = (bytes + 63) & ~size_t(63);
        if (sz == 0) sz = 64;
#ifdef _WIN32
        ptr = (uint8_t*)_aligned_malloc(sz, 64);
#else
        ptr = (uint8_t*)std::aligned_alloc(64, sz);
#endif
    }
    ~RawAlignedBuf() {
#ifdef _WIN32
        if (ptr) _aligned_free(ptr);
#else
        if (ptr) std::free(ptr);
#endif
    }
    RawAlignedBuf(const RawAlignedBuf&) = delete;
    RawAlignedBuf& operator=(const RawAlignedBuf&) = delete;
};

static bool build_rf_dag(const Circuit& c, RegFileInfo& rf, SimplifiedDAG& dag) {
    const int I = c.I, F = c.F, G = c.G, O = c.O;
    const int ff_base = 2 + I;
    const int g_base = 2 + I + F;
    const int N = g_base + G;
    const int R = rf.R, W = rf.W, P = rf.P;
    const int num_mouts = rf.num_mouts;
    const int mout_base = 1 + I + F;
    const int first_gate = mout_base + num_mouts;

    std::vector<PureXorOut> pure_xor_outs;
    std::vector<uint8_t> o_is_px;
    extract_pure_xor_outs(c, pure_xor_outs, o_is_px);

    std::unique_ptr<uint32_t[]> sig_to_lit_up(new uint32_t[N]);
    uint32_t* sig_to_lit = sig_to_lit_up.get();
    sig_to_lit[0] = 0;
    sig_to_lit[1] = 1;
    for (int s = 2; s < g_base; s++) sig_to_lit[s] = (uint32_t)(s - 1) << 1;
    for (int s = g_base; s < N; s++) {
        int mo = rf.sig_to_mout[s];
        if (mo >= 0) sig_to_lit[s] = (uint32_t)(mout_base + mo) << 1;
    }

    std::vector<SimpGate> raw_gates;
    raw_gates.reserve(G / 2 + 1024);
    std::vector<int> raw_stage;
    raw_stage.reserve(G / 2 + 1024);
    auto htab = std::make_unique<FastGateCache>();
    htab->init();
    int cur_stage_id = 1;

    auto make_and_impl = [&](auto& sa, auto& sx, uint32_t a, uint32_t b) -> uint32_t {
        if (a == 0 || b == 0) return 0;
        if (a == 1) return b;
        if (b == 1) return a;
        if (a == b) return a;
        if ((a ^ 1u) == b) return 0;
        if (a > b) std::swap(a, b);
        for (int pass = 0; pass < 2; pass++) {
            uint32_t x = pass ? b : a, y = pass ? a : b, ny = y >> 1;
            if ((int)ny >= first_gate) {
                const SimpGate& gy = raw_gates[ny - first_gate];
                uint32_t inv_y = y & 1u;
                if (gy.op == 0 && ((gy.l0 >> 1) == (x >> 1) || (gy.l1 >> 1) == (x >> 1))) {
                    uint32_t u = ((gy.l0 >> 1) == (x >> 1)) ? gy.l0 : gy.l1;
                    uint32_t cl = ((gy.l0 >> 1) == (x >> 1)) ? gy.l1 : gy.l0;
                    if (!inv_y) return (u == x) ? sa(sa, sx, x, cl) : 0u;
                    else return (u == x) ? sa(sa, sx, x, cl ^ 1u) : x;
                } else if (gy.op == 1 && ((gy.l0 >> 1) == (x >> 1) || (gy.l1 >> 1) == (x >> 1))) {
                    uint32_t u = ((gy.l0 >> 1) == (x >> 1)) ? gy.l0 : gy.l1;
                    uint32_t cl = ((gy.l0 >> 1) == (x >> 1)) ? gy.l1 : gy.l0;
                    return sa(sa, sx, x, cl ^ ((u != x ? 1u : 0u) ^ inv_y) ^ 1u);
                }
            }
        }
        uint32_t ngi = (uint32_t)raw_gates.size();
        uint32_t fg = htab->find_or_insert(raw_gates, 0, a, b, 0, ngi);
        if (fg != 0xFFFFFFFFu) return (uint32_t)(first_gate + fg) << 1;
        raw_gates.push_back({0, a, b, 0});
        raw_stage.push_back(cur_stage_id);
        return (uint32_t)(first_gate + ngi) << 1;
    };
    auto make_xor_impl = [&](auto& sa, auto& sx, uint32_t a, uint32_t b) -> uint32_t {
        if (a == 0) return b;
        if (a == 1) return b ^ 1u;
        if (b == 0) return a;
        if (b == 1) return a ^ 1u;
        if (a == b) return 0;
        if ((a ^ 1u) == b) return 1;
        uint32_t inv = (a & 1u) ^ (b & 1u);
        a &= ~1u; b &= ~1u;
        if (a > b) std::swap(a, b);
        for (int pass = 0; pass < 2; pass++) {
            uint32_t x = pass ? b : a, y = pass ? a : b, ny = y >> 1;
            if ((int)ny >= first_gate) {
                const SimpGate& gy = raw_gates[ny - first_gate];
                if (gy.op == 1) {
                    if (gy.l0 == x) return gy.l1 ^ inv;
                    if (gy.l1 == x) return gy.l0 ^ inv;
                    if ((gy.l0 ^ 1u) == x) return gy.l1 ^ inv ^ 1u;
                    if ((gy.l1 ^ 1u) == x) return gy.l0 ^ inv ^ 1u;
                } else if (gy.op == 0 && ((gy.l0 >> 1) == (x >> 1) || (gy.l1 >> 1) == (x >> 1))) {
                    uint32_t u = ((gy.l0 >> 1) == (x >> 1)) ? gy.l0 : gy.l1;
                    uint32_t cl = ((gy.l0 >> 1) == (x >> 1)) ? gy.l1 : gy.l0;
                    if (u == x) return sa(sa, sx, x, cl ^ 1u) ^ inv;
                    else return sa(sa, sx, x ^ 1u, cl ^ 1u) ^ 1u ^ inv;
                }
            }
        }
        uint32_t ngi = (uint32_t)raw_gates.size();
        uint32_t fg = htab->find_or_insert(raw_gates, 1, a, b, 0, ngi);
        if (fg != 0xFFFFFFFFu) return ((uint32_t)(first_gate + fg) << 1) ^ inv;
        raw_gates.push_back({1, a, b, 0});
        raw_stage.push_back(cur_stage_id);
        return ((uint32_t)(first_gate + ngi) << 1) ^ inv;
    };
    auto make_and = [&](uint32_t a, uint32_t b) { return make_and_impl(make_and_impl, make_xor_impl, a, b); };
    auto make_xor = [&](uint32_t a, uint32_t b) { return make_xor_impl(make_and_impl, make_xor_impl, a, b); };
    auto make_mux = [&](uint32_t s, uint32_t a, uint32_t b) -> uint32_t {
        if (s == 0) return a;
        if (s == 1) return b;
        if (s & 1u) { s ^= 1u; std::swap(a, b); }
        if (a == b) return a;
        if ((a ^ 1u) == b) return make_xor(s, a);
        if (a == 0) return make_and(s, b);
        if (a == 1) return make_and(s, b ^ 1u) ^ 1u;
        if (b == 0) return make_and(s ^ 1u, a);
        if (b == 1) return make_and(s ^ 1u, a ^ 1u) ^ 1u;
        if (a == s) return make_and(s, b);
        if (a == (s ^ 1u)) return make_and(s, b ^ 1u) ^ 1u;
        if (b == s) return make_and(s ^ 1u, a ^ 1u) ^ 1u;
        if (b == (s ^ 1u)) return make_and(s ^ 1u, a);
        uint32_t inv = a & 1u;
        a ^= inv; b ^= inv;
        uint32_t ngi = (uint32_t)raw_gates.size();
        uint32_t fg = htab->find_or_insert(raw_gates, 2, s, a, b, ngi);
        if (fg != 0xFFFFFFFFu) return ((uint32_t)(first_gate + fg) << 1) ^ inv;
        raw_gates.push_back({2, s, a, b});
        raw_stage.push_back(cur_stage_id);
        return ((uint32_t)(first_gate + ngi) << 1) ^ inv;
    };

    const uint8_t* tp_p = c.type.data();
    const int* in0_p = c.in0.data();
    const int* in1_p = c.in1.data();
    const int* in2_p = c.in2.data();
    const int* d_p = c.d.data();
    const uint8_t* own_p = rf.gate_owner.data();
    const int32_t* s2m_p = rf.sig_to_mout.data();

    // Single-pass fused COI + Iterative Post-Order DFS + Simplify!
    // vis[u]: 0 = unvisited, 1 = on dfs stack, 2 = done!
    std::vector<uint8_t> seq_vis(N, 0);
    std::vector<uint8_t> s0_mout_used_by_s1(num_mouts, 0);
    std::vector<int32_t> s2_roots;
    s2_roots.reserve(F + O + 1024);
    std::vector<int32_t> stk;
    stk.reserve(G / 2 + 64);

    auto is_cheap_leaf = [&](int u) -> bool {
        int g = u - g_base;
        uint8_t tp = tp_p[g];
        int a = in0_p[g]; if (a >= g_base && own_p[a - g_base] == 0) return false;
        if (tp != 6) {
            int b = in1_p[g]; if (b >= g_base && own_p[b - g_base] == 0) return false;
            if (tp == 7) { int k = in2_p[g]; if (k >= g_base && own_p[k - g_base] == 0) return false; }
        }
        return true;
    };

    auto touch_ff = [&](int s) {
        if (s >= ff_base && s < g_base && !seq_vis[s]) {
            seq_vis[s] = 2;
            int f = s - ff_base;
            if (!rf.is_rf_ff[f]) s2_roots.push_back(d_p[f]);
        }
    };

    // Pass 1 (Stage 1): Iterative Post-Order DFS from ALL wdata_sig (push cheap leaf children FIRST so popped LAST right before parent!)
    cur_stage_id = 1;
    for (int p = 0; p < P; p++) {
        for (int b = 0; b < W; b++) {
            int r = rf.write_ports[p].wdata_sig[b];
            if (r < g_base) { touch_ff(r); continue; }
            int rg = r - g_base;
            if (own_p[rg] == 2) return false; // wdata depends on wmux -> cycle!
            if (own_p[rg] != 0) {
                int mo = s2m_p[r];
                if (mo >= 0) s0_mout_used_by_s1[mo] = 1;
                continue;
            }
            if (seq_vis[r] == 2) continue;
            stk.push_back(r);
            while (!stk.empty()) {
                int u = stk.back();
                uint8_t vu = seq_vis[u];
                if (vu == 2) { stk.pop_back(); continue; }
                int g = u - g_base;
                uint8_t tp = tp_p[g];
                if (vu == 0) {
                    seq_vis[u] = 1;
                    int ins[3] = { in0_p[g], in1_p[g], in2_p[g] };
                    int nin = (tp == 6) ? 1 : ((tp == 7) ? 3 : 2);
                    int push_l[3], nl = 0, push_d[3], nd = 0;
                    for (int k = 0; k < nin; k++) {
                        int s = ins[k];
                        if (s >= g_base) {
                            int sg = s - g_base;
                            if (own_p[sg] == 2) return false;
                            if (own_p[sg] != 0) {
                                int mo = s2m_p[s];
                                if (mo >= 0) s0_mout_used_by_s1[mo] = 1;
                            } else if (seq_vis[s] == 0) {
                                if (is_cheap_leaf(s)) push_l[nl++] = s;
                                else push_d[nd++] = s;
                            }
                        } else {
                            touch_ff(s);
                        }
                    }
                    for (int i = 0; i < nl; i++) stk.push_back(push_l[i]);
                    for (int i = 0; i < nd; i++) stk.push_back(push_d[i]);
                } else {
                    stk.pop_back();
                    seq_vis[u] = 2;
                    uint32_t a = sig_to_lit[in0_p[g]];
                    uint32_t b2 = (tp != 6) ? sig_to_lit[in1_p[g]] : 0u;
                    uint32_t k = (tp == 7) ? sig_to_lit[in2_p[g]] : 0u;
                    uint32_t res = 0;
                    switch (tp) {
                        case 0: res = make_and(a, b2); break;
                        case 1: res = make_and(a ^ 1u, b2 ^ 1u) ^ 1u; break;
                        case 2: res = make_xor(a, b2); break;
                        case 3: res = make_and(a, b2) ^ 1u; break;
                        case 4: res = make_and(a ^ 1u, b2 ^ 1u); break;
                        case 5: res = make_xor(a, b2) ^ 1u; break;
                        case 6: res = a ^ 1u; break;
                        case 7: res = make_mux(a, b2, k); break;
                    }
                    sig_to_lit[u] = res;
                }
            }
        }
    }

    // Pass 2 (Stage 2): Iterative Post-Order DFS from c.out, pure_xor FF leaves, RF inputs, and non-RF FFs!
    cur_stage_id = 2;
    for (int j = 0; j < O; j++) {
        if (!o_is_px[j]) {
            int s = c.out[j];
            if (s >= g_base) s2_roots.push_back(s);
            else touch_ff(s);
        }
    }
    for (const auto& px : pure_xor_outs) for (int f : px.ff_idx) touch_ff(ff_base + f);
    for (int p = 0; p < P; p++) {
        touch_ff(rf.write_ports[p].we_sig);
        for (int d = 0; d < rf.logR; d++) touch_ff(rf.write_ports[p].addr_sig[d]);
    }
    for (const auto& rp : rf.read_ports) for (int d = 0; d < rf.logR; d++) touch_ff(rp.sel_sig[d]);

    for (size_t ri = 0; ri < s2_roots.size(); ri++) {
        int r = s2_roots[ri];
        if (r < g_base) { touch_ff(r); continue; }
        if (own_p[r - g_base] != 0 || seq_vis[r] == 2) continue;
        stk.push_back(r);
        while (!stk.empty()) {
            int u = stk.back();
            uint8_t vu = seq_vis[u];
            if (vu == 2) { stk.pop_back(); continue; }
            int g = u - g_base;
            uint8_t tp = tp_p[g];
            if (vu == 0) {
                seq_vis[u] = 1;
                int ins[3] = { in0_p[g], in1_p[g], in2_p[g] };
                int nin = (tp == 6) ? 1 : ((tp == 7) ? 3 : 2);
                int push_l[3], nl = 0, push_d[3], nd = 0;
                for (int k = 0; k < nin; k++) {
                    int s = ins[k];
                    if (s >= g_base) {
                        if (own_p[s - g_base] == 0 && seq_vis[s] == 0) {
                            if (is_cheap_leaf(s)) push_l[nl++] = s;
                            else push_d[nd++] = s;
                        }
                    } else touch_ff(s);
                }
                for (int i = 0; i < nl; i++) stk.push_back(push_l[i]);
                for (int i = 0; i < nd; i++) stk.push_back(push_d[i]);
            } else {
                stk.pop_back();
                seq_vis[u] = 2;
                uint32_t a = sig_to_lit[in0_p[g]];
                uint32_t b2 = (tp != 6) ? sig_to_lit[in1_p[g]] : 0u;
                uint32_t k = (tp == 7) ? sig_to_lit[in2_p[g]] : 0u;
                uint32_t res = 0;
                switch (tp) {
                    case 0: res = make_and(a, b2); break;
                    case 1: res = make_and(a ^ 1u, b2 ^ 1u) ^ 1u; break;
                    case 2: res = make_xor(a, b2); break;
                    case 3: res = make_and(a, b2) ^ 1u; break;
                    case 4: res = make_and(a ^ 1u, b2 ^ 1u); break;
                    case 5: res = make_xor(a, b2) ^ 1u; break;
                    case 6: res = a ^ 1u; break;
                    case 7: res = make_mux(a, b2, k); break;
                }
                sig_to_lit[u] = res;
            }
        }
    }

    // Backward DCE from non-RF d[], out[], and wdata!
    const int num_raw = (int)raw_gates.size();
    std::vector<uint8_t> live(num_raw, 0);
    auto mark_lit = [&](uint32_t l) {
        int nid = (int)(l >> 1);
        if (nid >= first_gate) live[nid - first_gate] = 1;
    };
    for (int f = 0; f < F; f++) if (!rf.is_rf_ff[f] && seq_vis[ff_base + f]) mark_lit(sig_to_lit[c.d[f]]);
    for (int j = 0; j < O; j++) if (!o_is_px[j]) mark_lit(sig_to_lit[c.out[j]]);
    for (int p = 0; p < P; p++)
        for (int b = 0; b < W; b++)
            mark_lit(sig_to_lit[rf.write_ports[p].wdata_sig[b]]);

    int num_live = 0;
    for (int gi = num_raw - 1; gi >= 0; gi--) {
        if (!live[gi]) continue;
        num_live++;
        const SimpGate& g = raw_gates[gi];
        mark_lit(g.l0); mark_lit(g.l1);
        if (g.op == 2) mark_lit(g.l2);
    }

    std::unique_ptr<uint32_t[]> o2n_up(new uint32_t[std::max(1, num_raw)]);
    uint32_t* old_to_new_lit = o2n_up.get();
    auto remap_lit = [&](uint32_t l) -> uint32_t {
        int nid = (int)(l >> 1);
        if (nid >= first_gate) return old_to_new_lit[nid - first_gate] ^ (l & 1u);
        return l;
    };

    dag = SimplifiedDAG{};
    dag.I = I; dag.F = F; dag.O = O;
    dag.num_mouts = num_mouts;
    dag.first_gate_node = first_gate;
    dag.gates.reserve(num_live);
    dag.stage_g_start.assign(4, 0);
    dag.stage_macros = { { 0 }, { 1 }, {} };

    rf.mout_is_s2_rmux.assign(num_mouts, 0);
    rf.any_dec_in_s0 = false;
    rf.s2_bblk = std::max(1, std::min(std::min(W, 16), 512 / R));
    dag.macros.resize(2);
    dag.macros[0].kind = 2; dag.macros[0].W = 0;
    dag.macros[1].kind = 3; dag.macros[1].W = 0;

    for (int p = P - 1; p >= 0; p--) {
        bool need_s0 = false;
        for (const auto& dt : rf.write_ports[p].raw_dec_taps) {
            if (s0_mout_used_by_s1[dt.mout_idx]) { need_s0 = true; break; }
        }
        rf.write_ports[p].dec_in_s0 = need_s0 ? 1 : 0;
        if (need_s0) rf.any_dec_in_s0 = true;
        auto tmp = rf.write_ports[p].raw_dec_taps;
        std::sort(tmp.begin(), tmp.end(), [](const auto& a, const auto& b) {
            return a.depth != b.depth ? a.depth < b.depth : a.idx < b.idx;
        });
        auto& dst_taps = need_s0 ? dag.macros[0].taps : dag.macros[1].taps;
        for (const auto& dt : tmp) dst_taps.push_back({ 0, 0, 0, dt.mout_idx, 0 });
    }

    struct RMOrd { uint16_t rp, base_r; uint8_t k, bit; int32_t mo; };
    std::vector<RMOrd> s0_roots, s0_wgs, s0_k23, s2_k23;
    for (size_t pi = 0; pi < rf.read_ports.size(); pi++) {
        for (const auto& rt : rf.read_ports[pi].raw_taps) {
            if (rt.k == rf.logR) {
                s0_roots.push_back({ (uint16_t)pi, rt.base_r, rt.k, rt.bit, rt.mout_idx });
            } else if (rt.k >= RF_WG_MIN_K) {
                s0_wgs.push_back({ (uint16_t)pi, rt.base_r, rt.k, rt.bit, rt.mout_idx });
            } else if (!s0_mout_used_by_s1[rt.mout_idx]) {
                rf.mout_is_s2_rmux[rt.mout_idx] = 1;
                s2_k23.push_back({ (uint16_t)pi, rt.base_r, rt.k, rt.bit, rt.mout_idx });
            } else {
                s0_k23.push_back({ (uint16_t)pi, rt.base_r, rt.k, rt.bit, rt.mout_idx });
            }
        }
    }
    std::sort(s0_k23.begin(), s0_k23.end(), [](const auto& a, const auto& b) {
        if (a.rp != b.rp) return a.rp < b.rp;
        if (a.k != b.k) return a.k < b.k;
        return a.bit != b.bit ? a.bit < b.bit : a.base_r < b.base_r;
    });
    for (const auto& x : s0_k23) dag.macros[0].taps.push_back({ 0, 0, 0, x.mo, 0 });

    std::sort(s0_roots.begin(), s0_roots.end(), [](const auto& a, const auto& b) {
        return a.rp != b.rp ? a.rp < b.rp : a.bit < b.bit;
    });
    for (const auto& x : s0_roots) dag.macros[0].taps.push_back({ 0, 0, 0, x.mo, 0 });

    std::sort(s0_wgs.begin(), s0_wgs.end(), [](const auto& a, const auto& b) {
        if (a.rp != b.rp) return a.rp < b.rp;
        if (a.k != b.k) return a.k < b.k;
        if (a.base_r != b.base_r) return a.base_r < b.base_r;
        return a.bit < b.bit;
    });
    for (const auto& x : s0_wgs) dag.macros[0].taps.push_back({ 0, 0, 0, x.mo, 0 });

    {
        const int bblk = (W == 16) ? 2 : 4;
        auto wt = rf.raw_wmux_taps;
        std::sort(wt.begin(), wt.end(), [&](const auto& a, const auto& b) {
            int ba = a.b / bblk, bb = b.b / bblk;
            if (ba != bb) return ba < bb;
            if (a.port != b.port) return a.port > b.port;
            if (a.b != b.b) return a.b < b.b;
            return a.r < b.r;
        });
        for (const auto& x : wt) dag.macros[1].taps.push_back({ 0, 0, 0, x.mout_idx, 0 });
    }
    // Macro 1: s2 rmux taps in exact bit-blocked emission order: (bit/s2_bblk asc, rp asc, k asc, bit asc, base_r asc)!
    {
        const int sb = rf.s2_bblk;
        std::sort(s2_k23.begin(), s2_k23.end(), [&](const auto& a, const auto& b) {
            int ba = a.bit / sb, bb = b.bit / sb;
            if (ba != bb) return ba < bb;
            if (a.rp != b.rp) return a.rp < b.rp;
            if (a.k != b.k) return a.k < b.k;
            if (a.bit != b.bit) return a.bit < b.bit;
            return a.base_r < b.base_r;
        });
        for (const auto& x : s2_k23) dag.macros[1].taps.push_back({ 0, 0, 0, x.mo, 0 });
    }

    int out_idx = 0, cur_s = 0;
    for (int gi = 0; gi < num_raw; gi++) {
        if (!live[gi]) continue;
        while (cur_s < raw_stage[gi]) {
            cur_s++;
            dag.stage_g_start[cur_s] = out_idx;
        }
        const SimpGate& og = raw_gates[gi];
        uint32_t new_nid = (uint32_t)(first_gate + out_idx);
        uint32_t nl0 = remap_lit(og.l0);
        uint32_t nl1 = remap_lit(og.l1);
        uint32_t nl2 = (og.op == 2) ? remap_lit(og.l2) : 0u;
        if (og.op == 0) {
            if ((nl0 & 1u) && (nl1 & 1u)) {
                dag.gates.push_back({ 3, nl0 ^ 1u, nl1 ^ 1u, 0u });
                old_to_new_lit[gi] = (new_nid << 1) | 1u;
            } else {
                dag.gates.push_back({ 0, nl0, nl1, 0u });
                old_to_new_lit[gi] = (new_nid << 1);
            }
        } else if (og.op == 1) {
            uint32_t flip = (nl0 & 1u) ^ (nl1 & 1u);
            dag.gates.push_back({ 1, nl0 & ~1u, nl1 & ~1u, 0u });
            old_to_new_lit[gi] = (new_nid << 1) | flip;
        } else {
            if (nl0 & 1u) { nl0 ^= 1u; std::swap(nl1, nl2); }
            uint32_t flip = nl1 & 1u;
            nl1 ^= flip; nl2 ^= flip;
            dag.gates.push_back({ 2, nl0, nl1, nl2 });
            old_to_new_lit[gi] = (new_nid << 1) | flip;
        }
        out_idx++;
    }
    while (cur_s < 3) { cur_s++; dag.stage_g_start[cur_s] = out_idx; }

    // Physical FF layout: RF FFs packed bit-major [b * rf_stride + r], non-RF FFs right after!
    dag.ff_phys.assign(F, 0);
    dag.ff_skip_store = rf.is_rf_ff;
    for (int r = 0; r < R; r++)
        for (int b = 0; b < W; b++)
            dag.ff_phys[rf.regs[r][b]] = b * rf.rf_stride + r;
    int next_ff_slot = W * rf.rf_stride;
    for (int f = 0; f < F; f++) if (!rf.is_rf_ff[f]) dag.ff_phys[f] = next_ff_slot++;
    dag.total_ff_slots = next_ff_slot;

    dag.d_lit.assign(F, 0u);
    for (int f = 0; f < F; f++) {
        if (!rf.is_rf_ff[f] && seq_vis[ff_base + f]) dag.d_lit[f] = remap_lit(sig_to_lit[c.d[f]]);
    }
    dag.o_lit.assign(O, 0u);
    for (int j = 0; j < O; j++) {
        if (!o_is_px[j]) dag.o_lit[j] = remap_lit(sig_to_lit[c.out[j]]);
    }
    dag.o_skip_store = std::move(o_is_px);
    dag.pure_xor_outs = std::move(pure_xor_outs);

    dag.min_lits.reserve((size_t)P * W);
    for (int p = 0; p < P; p++)
        for (int b = 0; b < W; b++)
            dag.min_lits.push_back(remap_lit(sig_to_lit[rf.write_ports[p].wdata_sig[b]]));
    dag.macro_in_start = { 0, 0 };
    dag.macro_in_end   = { 0, P * W };
    return true;
}

static std::vector<uint64_t> simulate_regfile(const Circuit& c, RegFileInfo&& rf) {
    SimplifiedDAG dag;
    if (!build_rf_dag(c, rf, dag)) return {};
    CompiledCircuit cc = compile_dag_jit(dag);
    if (!cc.valid) return {};

    const int I = c.I, O = c.O, M = c.M, T = c.T;
    const int R = rf.R, W = rf.W, P = rf.P, logR = rf.logR;
    const int ff_base = 2 + I;
    const int mout_base = 1 + I + c.F;
    const int first_gate = dag.first_gate_node;

    auto get_ff_off = [&](int f) -> int32_t { return dag.ff_phys[f] * 32; };
    auto resolve_base_sig = [&](int orig_sig, uint8_t extra_inv) -> ArithMacro::InRef {
        if (orig_sig == 0) return { extra_inv ? cc.off_const1 : cc.off_const0, 0, 0 };
        if (orig_sig == 1) return { extra_inv ? cc.off_const0 : cc.off_const1, 0, 0 };
        if (orig_sig < ff_base) return { cc.off_pi + (orig_sig - 2) * 32, 0, extra_inv };
        return { get_ff_off(orig_sig - ff_base), 1, extra_inv };
    };
    auto resolve_min_ref = [&](int min_idx) -> ArithMacro::InRef {
        uint32_t lit = dag.min_lits[min_idx];
        int nid = (int)(lit >> 1);
        uint8_t inv = (uint8_t)(lit & 1u);
        if (nid == 0) return { inv ? cc.off_const1 : cc.off_const0, 0, 0 };
        if (nid <= I) return { cc.off_pi + (nid - 1) * 32, 0, inv };
        if (nid < mout_base) return { get_ff_off(nid - 1 - I), 1, inv };
        if (nid < first_gate) return { cc.off_mout + cc.mout_phys_slot[nid - mout_base] * 32, 0, inv };
        return { cc.off_min + cc.min_slot_for_idx[min_idx] * 32, 0, inv };
    };
    auto resolve_mout_dst = [&](int mo, uint8_t& is_ff, int32_t& disp) -> bool {
        if (cc.mout_direct_ff[mo] >= 0) {
            is_ff = 1; disp = get_ff_off(cc.mout_direct_ff[mo]); return true;
        }
        if (cc.mout_phys_slot[mo] >= 0) {
            is_ff = 0; disp = cc.off_mout + cc.mout_phys_slot[mo] * 32; return true;
        }
        return false;
    };

    // Resolve Read Ports: roots & k>=RF_WG_MIN_K -> s0 word-gather; Stage-2-only k=2..7 -> bit-blocked s2_pbs!
    rf.flat_wg_dst.clear();
    const int num_rp = (int)rf.read_ports.size();
    rf.s2_nblks = (W + rf.s2_bblk - 1) / rf.s2_bblk;
    rf.s2_pbs.assign((size_t)rf.s2_nblks * num_rp, RegFileInfo::S2PortBlk{});
    for (int pi = 0; pi < num_rp; pi++) {
        auto& rp = rf.read_ports[pi];
        for (int d = 0; d < logR; d++) rp.sel_ref[d] = resolve_base_sig(rp.sel_sig[d], 0);
        std::memset(rp.root_active, 0, sizeof(rp.root_active));
        rp.any_root_active = false;
        rp.max_s0_k = 0;
        rp.max_s2_k = 0;
        struct PendingWT { uint16_t base_r; uint8_t k; uint8_t bit; uint8_t is_ff; int32_t disp; };
        std::vector<PendingWT> pwt;
        for (const auto& rt : rp.raw_taps) {
            uint8_t is_ff = 0; int32_t disp = 0;
            if (!resolve_mout_dst(rt.mout_idx, is_ff, disp)) continue;
            if (rt.k == logR) {
                rp.root_active[rt.bit] = 1;
                rp.root_is_ff[rt.bit] = is_ff;
                rp.root_disp[rt.bit] = disp;
                rp.any_root_active = true;
            } else if (rt.k >= RF_WG_MIN_K) {
                pwt.push_back({ rt.base_r, rt.k, rt.bit, is_ff, disp });
            } else if (rf.mout_is_s2_rmux[rt.mout_idx]) {
                int blk = rt.bit / rf.s2_bblk;
                auto& dst = rf.s2_pbs[(size_t)blk * num_rp + pi];
                if (rt.k > dst.max_k) dst.max_k = rt.k;
                if (rt.k == 2) dst.k2.push_back({ rt.base_r, rt.bit, is_ff, disp });
                else if (rt.k == 3) dst.k3.push_back({ rt.base_r, rt.bit, is_ff, disp });
                else if (rt.k == 4) dst.k4.push_back({ rt.base_r, rt.bit, is_ff, disp });
                else if (rt.k == 5) dst.k5.push_back({ rt.base_r, rt.bit, is_ff, disp });
                else if (rt.k == 6) dst.k6.push_back({ rt.base_r, rt.bit, is_ff, disp });
                else if (rt.k == 7) dst.k7.push_back({ rt.base_r, rt.bit, is_ff, disp });
            } else {
                rp.s0_taps_k[rt.k].push_back({ rt.base_r, rt.bit, is_ff, disp });
                if (rt.k > rp.max_s0_k) rp.max_s0_k = rt.k;
            }
        }
        auto sort_rm = [](auto& v) {
            std::sort(v.begin(), v.end(), [](const auto& a, const auto& b) {
                return a.bit != b.bit ? a.bit < b.bit : a.base_r < b.base_r;
            });
        };
        for (int k = 2; k <= 7; k++) sort_rm(rp.s0_taps_k[k]);
        for (int blk = 0; blk < rf.s2_nblks; blk++) {
            auto& pb = rf.s2_pbs[(size_t)blk * num_rp + pi];
            sort_rm(pb.k2); sort_rm(pb.k3); sort_rm(pb.k4);
            sort_rm(pb.k5); sort_rm(pb.k6); sort_rm(pb.k7);
        }
        std::sort(pwt.begin(), pwt.end(), [](const auto& a, const auto& b) {
            if (a.k != b.k) return a.k < b.k;
            if (a.base_r != b.base_r) return a.base_r < b.base_r;
            return a.bit < b.bit;
        });
        for (size_t i = 0; i < pwt.size(); ) {
            size_t j = i + 1;
            while (j < pwt.size() && pwt[j].k == pwt[i].k && pwt[j].base_r == pwt[i].base_r) j++;
            uint16_t ts = (uint16_t)rp.word_taps.size();
            for (size_t t = i; t < j; t++) {
                int32_t fidx = (int32_t)rf.flat_wg_dst.size();
                rf.flat_wg_dst.push_back({ pwt[t].is_ff, pwt[t].disp });
                rp.word_taps.push_back({ pwt[t].bit, pwt[t].is_ff, pwt[t].disp, fidx });
            }
            uint16_t te = (uint16_t)rp.word_taps.size();
            rp.word_groups.push_back({ pwt[i].base_r, pwt[i].k, ts, te });
            i = j;
        }
    }

    // Resolve Write Ports
    for (int p = 0; p < P; p++) {
        auto& wp = rf.write_ports[p];
        wp.we_ref = resolve_base_sig(wp.we_sig, wp.we_neg);
        for (int d = 0; d < logR; d++) wp.addr_ref[d] = resolve_base_sig(wp.addr_sig[d], wp.addr_inv[d]);
        wp.wdata_ref.resize(W);
        for (int b = 0; b < W; b++) wp.wdata_ref[b] = resolve_min_ref(p * W + b);

        for (const auto& dt : wp.raw_dec_taps) {
            uint8_t is_ff = 0; int32_t disp = 0;
            if (resolve_mout_dst(dt.mout_idx, is_ff, disp)) {
                wp.dec_taps.push_back({ dt.depth, dt.idx, is_ff, disp });
            }
        }
        std::sort(wp.dec_taps.begin(), wp.dec_taps.end(), [](const auto& a, const auto& b) {
            if (a.depth != b.depth) return a.depth < b.depth;
            return a.idx < b.idx;
        });
        std::memset(wp.dec_tap_lvl_start, 0, sizeof(wp.dec_tap_lvl_start));
        int cur_d = 1;
        for (int ti = 0; ti < (int)wp.dec_taps.size(); ti++) {
            while (cur_d < wp.dec_taps[ti].depth) {
                cur_d++;
                wp.dec_tap_lvl_start[cur_d] = ti;
            }
        }
        while (cur_d <= logR) {
            cur_d++;
            wp.dec_tap_lvl_start[cur_d] = (int)wp.dec_taps.size();
        }
    }

    // Resolve Write-MUX taps grouped by (b, p), sorted by r ascending!
    std::vector<std::vector<RegFileInfo::WMTap>> wm_buckets((size_t)W * P);
    for (const auto& wt : rf.raw_wmux_taps) {
        uint8_t is_ff = 0; int32_t disp = 0;
        if (resolve_mout_dst(wt.mout_idx, is_ff, disp)) {
            wm_buckets[(size_t)wt.b * P + wt.port].push_back({ wt.r, is_ff, disp });
        }
    }
    rf.wmux_tap_start.assign((size_t)W * P + 1, 0);
    rf.wmux_taps.reserve(rf.raw_wmux_taps.size());
    for (int bp = 0; bp < W * P; bp++) {
        rf.wmux_tap_start[bp] = (int32_t)rf.wmux_taps.size();
        auto& bkt = wm_buckets[bp];
        std::sort(bkt.begin(), bkt.end(), [](const auto& a, const auto& b) { return a.r < b.r; });
        for (const auto& x : bkt) rf.wmux_taps.push_back(x);
    }
    rf.wmux_tap_start[W * P] = (int32_t)rf.wmux_taps.size();

    std::vector<uint64_t> hash_tbl((size_t)T * O);
    for (int t = 0; t < T; t++)
        for (int j = 0; j < O; j++)
            hash_tbl[(size_t)t * O + j] = mix64((uint64_t)t * (uint64_t)O + (uint64_t)j);

    alignas(32) static const uint64_t nibble_masks[16][4] = {
        {0,0,0,0}, {~0ULL,0,0,0}, {0,~0ULL,0,0}, {~0ULL,~0ULL,0,0},
        {0,0,~0ULL,0}, {~0ULL,0,~0ULL,0}, {0,~0ULL,~0ULL,0}, {~0ULL,~0ULL,~0ULL,0},
        {0,0,0,~0ULL}, {~0ULL,0,0,~0ULL}, {0,~0ULL,0,~0ULL}, {~0ULL,~0ULL,0,~0ULL},
        {0,0,~0ULL,~0ULL}, {~0ULL,0,~0ULL,~0ULL}, {0,~0ULL,~0ULL,~0ULL}, {~0ULL,~0ULL,~0ULL,~0ULL}
    };

    std::vector<uint64_t> ans(M, 0ULL);
    const int num_batches = (M + 255) >> 8;
    const size_t ff_bytes = std::max<size_t>(64, (size_t)dag.total_ff_slots * 32);
    const size_t reg_word_bytes = (size_t)256 * R * (W / 8);
    const size_t sel_buf_bytes = (size_t)P * R * 32;
    int root_stride = (num_rp * W + 7) & ~7;
    if ((root_stride & 15) == 0) root_stride += 8;
    int wg_stride = ((int)rf.flat_wg_dst.size() + 7) & ~7;
    if ((wg_stride & 15) == 0) wg_stride += 8;
    const size_t root_c_bytes = std::max<size_t>(64, (size_t)8 * root_stride * 4);
    const size_t wg_c_bytes = std::max<size_t>(64, (size_t)8 * wg_stride * 4);
    const int nthreads = std::min(16, num_batches);

    auto al64 = [](size_t x) { return (x + 63) & ~size_t(63); };
    const size_t o_st   = 0;
    const size_t o_f0   = o_st   + al64(cc.state_bytes);
    const size_t o_f1   = o_f0   + al64(ff_bytes);
    const size_t o_rw   = o_f1   + al64(ff_bytes);
    const size_t o_sel  = o_rw   + al64(reg_word_bytes);
    const size_t o_asel = o_sel  + al64(rf.any_dec_in_s0 ? sel_buf_bytes : 64);
    const size_t o_wa   = o_asel + al64(sel_buf_bytes + 128);
    const size_t o_we   = o_wa   + al64((size_t)P * 256);
    const size_t o_rc   = o_we   + al64((size_t)P * 32);
    const size_t o_wg   = o_rc   + al64(root_c_bytes);
    const size_t raw_stride = o_wg + al64(wg_c_bytes);
    const size_t stride = ((raw_stride + 4095) & ~size_t(4095)) + 64;

    RawAlignedBuf pool(stride * (size_t)nthreads);
    if (!pool.ptr) return {};

    #pragma omp parallel num_threads(nthreads)
    {
        const int tid = omp_get_thread_num();
        uint8_t* base = pool.ptr + stride * (size_t)tid;
        uint8_t* state = base + o_st;
        __m256i* sel_buf = reinterpret_cast<__m256i*>(base + o_sel);
        __m256i* act_sel = reinterpret_cast<__m256i*>(base + o_asel);
        uint8_t* waddr_buf = base + o_wa;
        __m256i* we_buf = reinterpret_cast<__m256i*>(base + o_we);
        uint32_t* root_c_buf = reinterpret_cast<uint32_t*>(base + o_rc);
        uint32_t* wg_c_buf = reinterpret_cast<uint32_t*>(base + o_wg);
        uint8_t* rw_ptr = base + o_rw;

        std::memset(state + cc.off_const0, 0, 32);
        std::memset(state + cc.off_const1, 0xFF, 32);

        #pragma omp for schedule(dynamic, 1)
        for (int batch = 0; batch < num_batches; batch++) {
            const int m0 = batch << 8;
            const int cnt = std::min(256, M - m0);

            uint8_t* ff_cur = base + o_f0;
            uint8_t* ff_nxt = base + o_f1;
            std::memset(ff_cur, 0, ff_bytes);
            std::memset(ff_nxt, 0, ff_bytes);
            std::memset(rw_ptr, 0, reg_word_bytes);

            uint64_t rng[256];
            for (int b = 0; b < cnt; b++) rng[b] = mix64(c.seed ^ (uint64_t)(m0 + b));
            for (int b = cnt; b < 256; b++) rng[b] = 0;

            alignas(32) uint64_t acc[256] = {};
            uint64_t* pi_ptr = reinterpret_cast<uint64_t*>(state + cc.off_pi);
            const uint8_t* out_bytes = state + cc.off_out;

            for (int t = 0; t < T; t++) {
                for (int lane = 0; lane < 4; lane++) {
                    uint64_t tmp[64];
                    const int bbase = lane << 6;
                    for (int b = 0; b < 64; b++) tmp[b] = splitmix64_next(&rng[bbase + b]);
                    transpose64x64(tmp);
                    for (int i = 0; i < I; i++) pi_ptr[(size_t)i * 4 + lane] = tmp[i];
                }

                if (W == 16) {
                    exec_rf_read_s0<16>(rf, state, ff_cur, ff_nxt, rw_ptr, sel_buf, waddr_buf, we_buf, root_c_buf, root_stride, wg_c_buf, wg_stride);
                    cc.run_stage(1, state, ff_cur, ff_nxt);
                    exec_rf_write<16>(rf, state, ff_cur, ff_nxt, rw_ptr, sel_buf, act_sel, waddr_buf, we_buf);
                } else if (W == 32) {
                    exec_rf_read_s0<32>(rf, state, ff_cur, ff_nxt, rw_ptr, sel_buf, waddr_buf, we_buf, root_c_buf, root_stride, wg_c_buf, wg_stride);
                    cc.run_stage(1, state, ff_cur, ff_nxt);
                    exec_rf_write<32>(rf, state, ff_cur, ff_nxt, rw_ptr, sel_buf, act_sel, waddr_buf, we_buf);
                } else {
                    exec_rf_read_s0<64>(rf, state, ff_cur, ff_nxt, rw_ptr, sel_buf, waddr_buf, we_buf, root_c_buf, root_stride, wg_c_buf, wg_stride);
                    cc.run_stage(1, state, ff_cur, ff_nxt);
                    exec_rf_write<64>(rf, state, ff_cur, ff_nxt, rw_ptr, sel_buf, act_sel, waddr_buf, we_buf);
                }
                exec_rf_read_s2(rf, state, ff_cur, ff_nxt);
                cc.run_stage(2, state, ff_cur, ff_nxt);
                cc.run_stage(3, state, ff_cur, ff_nxt);
                eval_pure_xor_outs(cc.pure_xor_outs, state, ff_cur, cc.off_out);

                const uint64_t* ht = &hash_tbl[(size_t)t * O];
                for (int j = 0; j < O; j++) {
                    __m256i hv = _mm256_set1_epi64x((long long)ht[j]);
                    const uint8_t* ob = out_bytes + (size_t)j * 32;
                    for (int byte_idx = 0; byte_idx < 32; byte_idx++) {
                        uint8_t v = ob[byte_idx];
                        __m256i* dst_lo = reinterpret_cast<__m256i*>(&acc[byte_idx * 8]);
                        __m256i m0v = _mm256_load_si256(reinterpret_cast<const __m256i*>(nibble_masks[v & 15]));
                        __m256i m1v = _mm256_load_si256(reinterpret_cast<const __m256i*>(nibble_masks[v >> 4]));
                        dst_lo[0] = _mm256_xor_si256(dst_lo[0], _mm256_and_si256(m0v, hv));
                        dst_lo[1] = _mm256_xor_si256(dst_lo[1], _mm256_and_si256(m1v, hv));
                    }
                }

                std::swap(ff_cur, ff_nxt);
            }

            for (int b = 0; b < cnt; b++) ans[m0 + b] = acc[b];
        }
    }
    return ans;
}

} // namespace

std::vector<uint64_t> simulate(const Circuit& c) {
    static bool omp_warmed = false;
    if (!omp_warmed) {
        omp_warmed = true;
        #pragma omp parallel
        {
            volatile int tid = omp_get_thread_num();
            (void)tid;
        }
    }

    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    if (M <= 0 || T <= 0 || O <= 0) return std::vector<uint64_t>(std::max(0, M), 0ULL);

    if ((uint64_t)G * (uint64_t)M * (uint64_t)T < 50000000ULL || G < 128) {
        return simulate_small(c);
    }

    RegFileInfo rf = extract_regfile_macro(c);
    if (rf.active) {
        auto rf_ans = simulate_regfile(c, std::move(rf));
        if (!rf_ans.empty()) return rf_ans;
    }

    ArithExtractResult arith = extract_arith_macros(c);
    SimplifiedDAG dag = build_simplified_dag(c, std::move(arith));
    const bool is_mult = !dag.macros.empty();
    CompiledCircuit cc = is_mult ? compile_unified_mult_jit(dag) : compile_dag_jit(dag);
    if (!cc.valid) return simulate_small(c);

    std::vector<uint64_t> hash_tbl((size_t)T * O);
    for (int t = 0; t < T; t++)
        for (int j = 0; j < O; j++)
            hash_tbl[(size_t)t * O + j] = mix64((uint64_t)t * (uint64_t)O + (uint64_t)j);

    alignas(32) static const uint64_t nibble_masks[16][4] = {
        {0,0,0,0}, {~0ULL,0,0,0}, {0,~0ULL,0,0}, {~0ULL,~0ULL,0,0},
        {0,0,~0ULL,0}, {~0ULL,0,~0ULL,0}, {0,~0ULL,~0ULL,0}, {~0ULL,~0ULL,~0ULL,0},
        {0,0,0,~0ULL}, {~0ULL,0,0,~0ULL}, {0,~0ULL,0,~0ULL}, {~0ULL,~0ULL,0,~0ULL},
        {0,0,~0ULL,~0ULL}, {~0ULL,0,~0ULL,~0ULL}, {0,~0ULL,~0ULL,~0ULL}, {~0ULL,~0ULL,~0ULL,~0ULL}
    };

    std::vector<uint64_t> ans(M, 0ULL);
    const int num_batches = (M + 255) >> 8;
    const size_t ff_bytes = std::max<size_t>(64, (size_t)F * 32);
    const int nthreads = (!is_mult && (cc.state_bytes > 1200000 || cc.total_code_bytes > 4000000) && num_batches >= 9)
                         ? 9 : std::min(16, num_batches);

    auto al64 = [](size_t x) { return (x + 63) & ~size_t(63); };
    const size_t o_st = 0;
    const size_t o_f0 = al64(cc.state_bytes);
    const size_t o_f1 = o_f0 + al64(ff_bytes);
    const size_t raw_stride = o_f1 + al64(ff_bytes);
    const size_t stride = ((raw_stride + 4095) & ~size_t(4095)) + 64;

    RawAlignedBuf pool(stride * (size_t)nthreads);
    if (!pool.ptr) return simulate_small(c);

    #pragma omp parallel num_threads(nthreads)
    {
        const int tid = omp_get_thread_num();
        uint8_t* base = pool.ptr + stride * (size_t)tid;
        uint8_t* state = base + o_st;
        std::memset(state + cc.off_const0, 0, 32);
        std::memset(state + cc.off_const1, 0xFF, 32);

        #pragma omp for schedule(dynamic, 1)
        for (int batch = 0; batch < num_batches; batch++) {
            const int m0 = batch << 8;
            const int cnt = std::min(256, M - m0);

            uint8_t* ff_cur = base + o_f0;
            uint8_t* ff_nxt = base + o_f1;
            std::memset(ff_cur, 0, ff_bytes);
            std::memset(ff_nxt, 0, ff_bytes);

            uint64_t rng[256];
            for (int b = 0; b < cnt; b++) rng[b] = mix64(c.seed ^ (uint64_t)(m0 + b));
            for (int b = cnt; b < 256; b++) rng[b] = 0;

            alignas(32) uint64_t acc[256] = {};
            uint64_t* pi_ptr = reinterpret_cast<uint64_t*>(state + cc.off_pi);
            const uint8_t* out_bytes = state + cc.off_out;

            for (int t = 0; t < T; t++) {
                for (int lane = 0; lane < 4; lane++) {
                    uint64_t tmp[64];
                    const int bbase = lane << 6;
                    for (int b = 0; b < 64; b++) tmp[b] = splitmix64_next(&rng[bbase + b]);
                    transpose64x64(tmp);
                    for (int i = 0; i < I; i++) pi_ptr[(size_t)i * 4 + lane] = tmp[i];
                }

                cc.run_stage(0, state, ff_cur, ff_nxt);
                eval_pure_xor_outs(cc.pure_xor_outs, state, ff_cur, cc.off_out);

                const uint64_t* ht = &hash_tbl[(size_t)t * O];
                for (int j = 0; j < O; j++) {
                    __m256i hv = _mm256_set1_epi64x((long long)ht[j]);
                    const uint8_t* ob = out_bytes + (size_t)j * 32;
                    for (int byte_idx = 0; byte_idx < 32; byte_idx++) {
                        uint8_t v = ob[byte_idx];
                        __m256i* dst_lo = reinterpret_cast<__m256i*>(&acc[byte_idx * 8]);
                        __m256i m0v = _mm256_load_si256(reinterpret_cast<const __m256i*>(nibble_masks[v & 15]));
                        __m256i m1v = _mm256_load_si256(reinterpret_cast<const __m256i*>(nibble_masks[v >> 4]));
                        dst_lo[0] = _mm256_xor_si256(dst_lo[0], _mm256_and_si256(m0v, hv));
                        dst_lo[1] = _mm256_xor_si256(dst_lo[1], _mm256_and_si256(m1v, hv));
                    }
                }

                std::swap(ff_cur, ff_nxt);
            }

            for (int b = 0; b < cnt; b++) ans[m0 + b] = acc[b];
        }
    }
    return ans;
}
