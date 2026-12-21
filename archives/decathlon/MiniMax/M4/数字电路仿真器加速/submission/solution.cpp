#include <immintrin.h>
#include <omp.h>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <algorithm>
#include <queue>

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

static inline uint64_t sm64(uint64_t* s) {
    uint64_t z = (*s += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}
static inline uint64_t mix64(uint64_t x) { return sm64(&x); }


template <class OS>
static inline void run_gates(__m256i* __restrict Vr, __m256i* __restrict Vb, const uint64_t* __restrict dp,
                             const OS* __restrict osp, const __m256i* __restrict KT, int G) {
    const uint64_t M18 = (1ULL << 18) - 1;
    int p = 0;
    for (; p + 1 < G; p += 2) {
        uint64_t d0 = dp[p], d1 = dp[p + 1];
        __m256i s0 = _mm256_load_si256(&Vr[d0 & M18]);
        __m256i a0 = _mm256_load_si256(&Vr[(d0 >> 18) & M18]);
        __m256i b0 = _mm256_load_si256(&Vr[(d0 >> 36) & M18]);
        const __m256i* k0 = KT + ((d0 >> 53) & 6);
        __m256i r0 = _mm256_xor_si256(_mm256_xor_si256(_mm256_andnot_si256(s0, a0), _mm256_load_si256(k0 + 1)),
                                      _mm256_and_si256(b0, _mm256_xor_si256(s0, _mm256_load_si256(k0))));
        _mm256_store_si256(&Vb[osp[p]], r0);
        __m256i s1 = _mm256_load_si256(&Vr[d1 & M18]);
        __m256i a1 = _mm256_load_si256(&Vr[(d1 >> 18) & M18]);
        __m256i b1 = _mm256_load_si256(&Vr[(d1 >> 36) & M18]);
        const __m256i* k1 = KT + ((d1 >> 53) & 6);
        __m256i r1 = _mm256_xor_si256(_mm256_xor_si256(_mm256_andnot_si256(s1, a1), _mm256_load_si256(k1 + 1)),
                                      _mm256_and_si256(b1, _mm256_xor_si256(s1, _mm256_load_si256(k1))));
        _mm256_store_si256(&Vb[osp[p + 1]], r1);
    }
    for (; p < G; p++) {
        uint64_t dsc = dp[p];
        __m256i s = _mm256_load_si256(&Vr[dsc & M18]);
        __m256i a = _mm256_load_si256(&Vr[(dsc >> 18) & M18]);
        __m256i b = _mm256_load_si256(&Vr[(dsc >> 36) & M18]);
        const __m256i* k = KT + ((dsc >> 53) & 6);
        __m256i r2 = _mm256_xor_si256(_mm256_xor_si256(_mm256_andnot_si256(s, a), _mm256_load_si256(k + 1)),
                                      _mm256_and_si256(b, _mm256_xor_si256(s, _mm256_load_si256(k))));
        _mm256_store_si256(&Vb[osp[p]], r2);
    }
}

std::vector<uint64_t> simulate(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    const int base = 2 + I + F;
    const uint64_t M18 = (1ULL << 18) - 1;
    const int RING = 1024;

    // ---------------- topological order (Kahn, FIFO) ----------------
    std::vector<int> indeg(G, 0);
    auto nin = [&](int k) { return c.type[k] == 6 ? 1 : (c.type[k] == 7 ? 3 : 2); };
    for (int k = 0; k < G; k++) {
        int ni = nin(k);
        if (c.in0[k] >= base) indeg[k]++;
        if (ni > 1 && c.in1[k] >= base) indeg[k]++;
        if (ni > 2 && c.in2[k] >= base) indeg[k]++;
    }
    std::vector<int> head(G + 1, 0);
    for (int k = 0; k < G; k++) {
        int ni = nin(k);
        if (c.in0[k] >= base) head[c.in0[k] - base + 1]++;
        if (ni > 1 && c.in1[k] >= base) head[c.in1[k] - base + 1]++;
        if (ni > 2 && c.in2[k] >= base) head[c.in2[k] - base + 1]++;
    }
    for (int k = 0; k < G; k++) head[k + 1] += head[k];
    std::vector<int> adj(head[G]);
    {
        std::vector<int> p(head.begin(), head.end() - 1);
        for (int k = 0; k < G; k++) {
            int ni = nin(k);
            if (c.in0[k] >= base) adj[p[c.in0[k] - base]++] = k;
            if (ni > 1 && c.in1[k] >= base) adj[p[c.in1[k] - base]++] = k;
            if (ni > 2 && c.in2[k] >= base) adj[p[c.in2[k] - base]++] = k;
        }
    }
    std::vector<int> order(G), order2(G);
    auto kahn = [&](bool lifo, std::vector<int>& ord) {
        std::vector<int> ind(indeg);
        std::vector<int> st(G);
        int top = 0, cnt = 0;
        if (lifo) { for (int k = G - 1; k >= 0; k--) if (!ind[k]) st[top++] = k; }
        else { for (int k = 0; k < G; k++) if (!ind[k]) st[top++] = k; }
        int qh = 0;
        if (lifo) {
            while (top > 0) {
                int k = st[--top];
                ord[cnt++] = k;
                for (int e = head[k]; e < head[k + 1]; e++) { int w = adj[e]; if (--ind[w] == 0) st[top++] = w; }
            }
        } else {
            while (qh < top) {
                int k = st[qh++];
                ord[cnt++] = k;
                for (int e = head[k]; e < head[k + 1]; e++) { int w = adj[e]; if (--ind[w] == 0) st[top++] = w; }
            }
        }
        for (int p = cnt; p < G; p++) ord[p] = p;
    };
    std::vector<int> ps(G), lu(G);
    auto lastUseOf = [&](std::vector<int>& ord) {
        for (int p = 0; p < G; p++) ps[ord[p]] = p;
        for (int k = 0; k < G; k++) lu[k] = -1;
        for (int k = 0; k < G; k++) {
            int ni = nin(k), p = ps[k];
            if (c.in0[k] >= base) lu[c.in0[k] - base] = std::max(lu[c.in0[k] - base], p);
            if (ni > 1 && c.in1[k] >= base) lu[c.in1[k] - base] = std::max(lu[c.in1[k] - base], p);
            if (ni > 2 && c.in2[k] >= base) lu[c.in2[k] - base] = std::max(lu[c.in2[k] - base], p);
        }
        for (int f = 0; f < F; f++) { int x = c.d[f]; if (x >= base) lu[x - base] = G; }
        for (int j = 0; j < O; j++) { int x = c.out[j]; if (x >= base) lu[x - base] = G; }
    };
    auto liveFrom = [&]() -> long {
        std::vector<int> die(G + 2, 0);
        for (int k = 0; k < G; k++) die[lu[k] < 0 ? ps[k] : lu[k]]++;
        long run = 0, mx = 0;
        for (int p = 0; p < G; p++) { run++; run -= die[p]; if (run > mx) mx = run; }
        return mx;
    };
    kahn(false, order);
    lastUseOf(order);
    long lf = liveFrom();
    std::vector<int> luF = lu;
    kahn(true, order2);
    lastUseOf(order2);
    long ll = liveFrom();
    long best = lf;
    if (ll < lf) { order.swap(order2); best = ll; }
    if (best > 45000 && G > 0) {
        std::vector<int> ind(indeg);
        std::priority_queue<std::pair<int,int>> pq;
        for (int k = 0; k < G; k++) if (!ind[k]) pq.push({luF[k], k});
        int cnt = 0;
        while (!pq.empty()) {
            int k = pq.top().second; pq.pop();
            order2[cnt++] = k;
            for (int e = head[k]; e < head[k + 1]; e++) { int w = adj[e]; if (--ind[w] == 0) pq.push({luF[w], w}); }
        }
        for (int p = cnt; p < G; p++) order2[p] = p;
        lastUseOf(order2);
        long lp = liveFrom();
        if (lp < best) order.swap(order2);
    }
    std::vector<int> pos(G);
    for (int p = 0; p < G; p++) pos[order[p]] = p;

    // ---------------- last use ----------------
    std::vector<int> lastUse(G, -1);
    for (int k = 0; k < G; k++) {
        int ni = nin(k), p = pos[k];
        if (c.in0[k] >= base) lastUse[c.in0[k] - base] = std::max(lastUse[c.in0[k] - base], p);
        if (ni > 1 && c.in1[k] >= base) lastUse[c.in1[k] - base] = std::max(lastUse[c.in1[k] - base], p);
        if (ni > 2 && c.in2[k] >= base) lastUse[c.in2[k] - base] = std::max(lastUse[c.in2[k] - base], p);
    }
    for (int f = 0; f < F; f++) { int x = c.d[f]; if (x >= base) lastUse[x - base] = G; }
    for (int j = 0; j < O; j++) { int x = c.out[j]; if (x >= base) lastUse[x - base] = G; }
    for (int k = 0; k < G; k++) if (lastUse[k] < 0) lastUse[k] = pos[k];

    // ---------------- slot allocation ----------------
    std::vector<int> dhead(G + 2, 0);
    std::vector<char> longLive(G, 0);
    for (int k = 0; k < G; k++) if (lastUse[k] - pos[k] >= RING) longLive[k] = 1;
    for (int k = 0; k < G; k++) if (longLive[k] && lastUse[k] < G) dhead[lastUse[k] + 1]++;
    for (int p = 0; p < G; p++) dhead[p + 1] += dhead[p];
    std::vector<int> dlist(dhead[G]);
    {
        std::vector<int> dp(dhead.begin(), dhead.begin() + G);
        for (int k = 0; k < G; k++) if (longLive[k] && lastUse[k] < G) dlist[dp[lastUse[k]]++] = k;
    }
    std::vector<int> pairOf(G, -1), outPair(G, 0);
    std::vector<int> freeStack;
    freeStack.reserve(4096);
    int npairs = 0;
    for (int p = 0; p < G; p++) {
        if (p > 0)
            for (int e = dhead[p - 1]; e < dhead[p]; e++) freeStack.push_back(pairOf[dlist[e]]);
        int k = order[p];
        if (!longLive[k]) { pairOf[k] = -1; outPair[p] = p & (RING - 1); continue; }
        int pr;
        if (!freeStack.empty()) { pr = freeStack.back(); freeStack.pop_back(); }
        else pr = npairs++;
        pairOf[k] = pr;
        outPair[p] = RING + pr;
    }

    // ---------------- descriptors ----------------
    // out = (s & b) ^ (~s & a) ; value at slot base+2*pair, complement at +1
    auto slotOf = [&](int sig) -> uint64_t {
        if (sig < base) return (uint64_t)sig;
        int k = sig - base;
        if (pairOf[k] < 0) return (uint64_t)(base + (pos[k] & (RING - 1)));
        return (uint64_t)(base + RING + pairOf[k]);
    };
    std::vector<uint64_t> desc(G);
    std::vector<uint16_t> out16(G);
    std::vector<uint32_t> out32(G);
    const bool smallOut = (RING + npairs) < 65536;
    for (int p = 0; p < G; p++) {
        int k = order[p];
        int t = c.type[k];
        uint64_t s, a, b;
        unsigned code = 0;  // bit0: M4 (0/1 slot), bit1: m (0/1 slot)
        switch (t) {
            case 0: s = slotOf(c.in0[k]); a = 0; b = slotOf(c.in1[k]); code = 0; break;
            case 3: s = slotOf(c.in0[k]); a = 0; b = slotOf(c.in1[k]); code = 2; break;
            case 1: s = slotOf(c.in0[k]); a = slotOf(c.in1[k]); b = 1; code = 0; break;
            case 4: s = slotOf(c.in0[k]); a = slotOf(c.in1[k]); b = 1; code = 2; break;
            case 2: s = 0; a = slotOf(c.in0[k]); b = slotOf(c.in1[k]); code = 1; break;
            case 5: s = 0; a = slotOf(c.in0[k]); b = slotOf(c.in1[k]); code = 3; break;
            case 6: s = 0; a = slotOf(c.in0[k]); b = 0; code = 2; break;
            default: s = slotOf(c.in0[k]); a = slotOf(c.in1[k]); b = slotOf(c.in2[k]); code = 0; break;
        }
        desc[p] = s | (a << 18) | (b << 36) | ((uint64_t)code << 54);
        if (smallOut) out16[p] = (uint16_t)outPair[p]; else out32[p] = (uint32_t)outPair[p];
    }
    std::vector<uint32_t> slotD(F), slotOut(O);
    for (int f = 0; f < F; f++) slotD[f] = (uint32_t)slotOf(c.d[f]);
    for (int j = 0; j < O; j++) slotOut[j] = (uint32_t)slotOf(c.out[j]);

    const int nslots = base + RING + npairs;

    // mix64 table
    std::vector<uint64_t> tab((size_t)T * O);
    for (size_t i = 0; i < tab.size(); i++) tab[i] = mix64((uint64_t)i);

    // ---------------- simulation ----------------
    const int NV = (M + 255) / 256;
    const int NGRP = NV;
    if (NGRP < 8) omp_set_num_threads(NGRP); else omp_set_num_threads(8);
    std::vector<uint64_t> H(M, 0);

    #pragma omp parallel
    {
        __m256i* V0 = (__m256i*)_mm_malloc((size_t)nslots * 2 * sizeof(__m256i), 64);
        __m256i* V1 = V0 + nslots;
        __m256i* ffnext = (__m256i*)_mm_malloc((size_t)(F > 0 ? F : 1) * sizeof(__m256i), 64);
        std::vector<uint64_t> st(256), r(256);
        std::vector<__m256i> planeH(64);
        __m256i* KT = (__m256i*)_mm_malloc(8 * sizeof(__m256i), 64);
        for (int i = 0; i < 4; i++) {
            _mm256_store_si256(&KT[2 * i], (i & 1) ? _mm256_set1_epi64x(-1LL) : _mm256_setzero_si256());
            _mm256_store_si256(&KT[2 * i + 1], (i & 2) ? _mm256_set1_epi64x(-1LL) : _mm256_setzero_si256());
        }

        #pragma omp for schedule(dynamic, 1)
        for (int g = 0; g < NGRP; g++) {
         for (int v = g * 2; v < g * 2 + 2 && v < NV; v++) {
            __m256i* V = (v == g * 2) ? V0 : V1;
            const int m0 = v * 256;
            const int cnt = std::min(256, M - m0);
            for (int m = 0; m < cnt; m++) st[m] = mix64(c.seed ^ (uint64_t)(m0 + m));
            _mm256_store_si256(&V[0], _mm256_setzero_si256());
            _mm256_store_si256(&V[1], _mm256_set1_epi64x(-1LL));
            for (int f = 0; f < F; f++) _mm256_store_si256(&V[2 + I + f], _mm256_setzero_si256());
            for (int b = 0; b < 64; b++) planeH[b] = _mm256_setzero_si256();
            const __m256i ones = _mm256_set1_epi64x(-1LL);
            const __m256i zero = _mm256_setzero_si256();

            for (int t = 0; t < T; t++) {
                // primary inputs
                uint64_t w[4][64];
                memset(w, 0, sizeof(w));
                for (int m = 0; m < cnt; m++) {
                    uint64_t x = sm64(&st[m]);
                    int wi = m >> 6, bit = m & 63;
                    for (int i = 0; i < I; i++) w[wi][i] |= ((x >> i) & 1ULL) << bit;
                }
                for (int i = 0; i < I; i++)
                    _mm256_store_si256(&V[2 + i], _mm256_set_epi64x((long long)w[3][i], (long long)w[2][i], (long long)w[1][i], (long long)w[0][i]));

                // gates
                const uint64_t* __restrict dp = desc.data();
                if (smallOut)
                    run_gates<uint16_t>(V, V + base, dp, out16.data(), KT, G);
                else
                    run_gates<uint32_t>(V, V + base, dp, out32.data(), KT, G);

                // outputs -> digest planes
                const uint64_t* tb = &tab[(size_t)t * O];
                for (int j = 0; j < O; j++) {
                    __m256i mk = _mm256_load_si256(&V[slotOut[j]]);
                    uint64_t val = tb[j];
                    for (int b = 0; b < 64; b++) {
                        __m256i en = _mm256_set1_epi64x(-(long long)((val >> b) & 1));
                        planeH[b] = _mm256_xor_si256(planeH[b], _mm256_and_si256(mk, en));
                    }
                }

                // flip-flops
                for (int f = 0; f < F; f++) _mm256_store_si256(&ffnext[f], _mm256_load_si256(&V[slotD[f]]));
                for (int f = 0; f < F; f++) _mm256_store_si256(&V[2 + I + f], _mm256_load_si256(&ffnext[f]));
            }

            // transpose planes -> digests
            uint64_t pw[4][64];
            for (int b = 0; b < 64; b++) {
                uint64_t tmp[4];
                _mm256_storeu_si256((__m256i*)tmp, planeH[b]);
                for (int i = 0; i < 4; i++) pw[i][b] = tmp[i];
            }
            for (int m = 0; m < cnt; m++) {
                uint64_t h = 0;
                int wi = m >> 6, bit = m & 63;
                for (int b = 0; b < 64; b++) h ^= ((pw[wi][b] >> bit) & 1ULL) << b;
                H[m0 + m] = h;
            }
            (void)zero;
         }
        }
        _mm_free(V0);
        _mm_free(ffnext);
        _mm_free(KT);
    }
    return H;
}
