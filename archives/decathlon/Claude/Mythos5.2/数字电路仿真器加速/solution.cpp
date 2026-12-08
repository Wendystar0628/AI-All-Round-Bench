#include <cstdint>
#include <vector>
#include <cstring>
#include <algorithm>
#include <utility>
#include <immintrin.h>
#include <omp.h>
#ifdef STATS
#include <cstdio>
#include <cstdlib>
#endif

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

namespace {

#ifdef STATS
static double TK0;
#define TICK(l) fprintf(stderr, "%-14s %7.1f ms%c", l, (omp_get_wtime() - TK0) * 1e3, 10)
#else
#define TICK(l) ((void)0)
#endif

inline uint64_t sm_next(uint64_t& s) {
    uint64_t z = (s += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}
inline uint64_t mix64(uint64_t x) { return sm_next(x); }

enum { K_CONST = 0, K_IN = 1, K_AND = 2, K_ANDN = 3, K_OR = 4, K_XOR = 5, K_MUX = 6, K_MUXN = 7, K_AFA = 8, K_U = 9, K_NK = 10 };

// Simplified network: node 0 = constant 0, nodes 1..I+F = inputs (PIs then FFs), then gates.
// A literal is node*2 + inverted.  AND: a&b, ANDN: ~a&b, OR: a|b, XOR: a^b, MUX: a?c:b, MUXN: a?~c:b.
struct Net {
    std::vector<uint8_t> kind;
    std::vector<int> a, b, c;
    std::vector<int> ht;
    uint32_t hmask = 0;
    void init(int nin, int expect) {
        kind.reserve((size_t)nin + expect + 1); a.reserve((size_t)nin + expect + 1);
        b.reserve((size_t)nin + expect + 1); c.reserve((size_t)nin + expect + 1);
        kind.assign(1 + nin, K_IN);
        kind[0] = K_CONST;
        a.assign(1 + nin, 0); b.assign(1 + nin, 0); c.assign(1 + nin, 0);
        uint32_t sz = 1024;
        while (sz < (uint32_t)expect * 2 + 16) sz <<= 1;
        ht.assign(sz, -1);
        hmask = sz - 1;
    }
    static inline uint32_t hashOf(uint8_t k, int x, int y, int z) {
        uint64_t h = (uint64_t)x * 0x9E3779B97F4A7C15ULL ^ ((uint64_t)y * 0xBF58476D1CE4E5B9ULL) ^ ((uint64_t)z * 0x94D049BB133111EBULL) ^ ((uint64_t)k << 57);
        h ^= h >> 29; h *= 0x9E3779B97F4A7C15ULL; h ^= h >> 32;
        return (uint32_t)h;
    }
    int find(uint8_t k, int x, int y, int z) const {
        uint32_t p = hashOf(k, x, y, z) & hmask;
        for (;;) {
            int e = ht[p];
            if (e < 0) return -1;
            if (kind[e] == k && a[e] == x && b[e] == y && c[e] == z) return e;
            p = (p + 1) & hmask;
        }
    }
    int node(uint8_t k, int x, int y, int z) {
        uint32_t p = hashOf(k, x, y, z) & hmask;
        for (;;) {
            int e = ht[p];
            if (e < 0) break;
            if (kind[e] == k && a[e] == x && b[e] == y && c[e] == z) return e;
            p = (p + 1) & hmask;
        }
        int id = (int)kind.size();
        kind.push_back(k); a.push_back(x); b.push_back(y); c.push_back(z);
        ht[p] = id;
        return id;
    }
    int mkAnd(int la, int lb) {
        if (la > lb) std::swap(la, lb);
        if (la == 0) return 0;
        if (la == 1) return lb;
        if (la == lb) return la;
        if ((la ^ lb) == 1) return 0;
        int na = la >> 1, nb = lb >> 1;
        bool ia = la & 1, ib = lb & 1;
        if (!ia && !ib) return node(K_AND, na, nb, 0) * 2;
        if (ia && !ib) return node(K_ANDN, na, nb, 0) * 2;
        if (!ia && ib) return node(K_ANDN, nb, na, 0) * 2;
        return node(K_OR, na, nb, 0) * 2 + 1;
    }
    int mkOr(int la, int lb) { return mkAnd(la ^ 1, lb ^ 1) ^ 1; }
    int mkXor(int la, int lb) {
        int p = (la ^ lb) & 1;
        int na = la >> 1, nb = lb >> 1;
        if (na == nb) return p;
        if (na > nb) std::swap(na, nb);
        if (na == 0) return nb * 2 + p;
        return node(K_XOR, na, nb, 0) * 2 + p;
    }
    int mkMux(int ls, int la, int lb) {
        if (ls == 0) return la;
        if (ls == 1) return lb;
        if (la == lb) return la;
        if (ls & 1) { std::swap(la, lb); ls ^= 1; }
        if ((la ^ lb) == 1) return mkXor(ls, la);
        if (la == 0) return mkAnd(ls, lb);
        if (la == 1) return mkOr(ls ^ 1, lb);
        if (lb == 0) return mkAnd(ls ^ 1, la);
        if (lb == 1) return mkOr(ls, la);
        if (la == ls) return mkAnd(ls, lb);
        if (la == (ls ^ 1)) return mkOr(ls ^ 1, lb);
        if (lb == ls) return mkOr(ls, la);
        if (lb == (ls ^ 1)) return mkAnd(ls ^ 1, la);
        int inv = la & 1; la ^= inv; lb ^= inv;
        int n = node((lb & 1) ? K_MUXN : K_MUX, ls >> 1, la >> 1, lb >> 1);
        return n * 2 + inv;
    }
};

inline void transpose64(uint64_t* a) {
    uint64_t m = 0x00000000FFFFFFFFULL;
    for (int j = 32; j != 0; j >>= 1, m ^= (m << j)) {
        for (int k = 0; k < 64; k = ((k | j) + 1) & ~j) {
            uint64_t t = ((a[k] >> j) ^ a[k | j]) & m;
            a[k] ^= (t << j);
            a[k | j] ^= t;
        }
    }
}

// ---------------------------------------------------------------- engine
// Program entries are byte offsets into the per-thread value array (slot * 32 * VW).
#define LDV(o, v) _mm256_load_si256((const __m256i*)(base + (o)) + (v))
#define STV(o, v, x) _mm256_store_si256((__m256i*)(base + (o)) + (v), (x))

template <int VW> __attribute__((noinline)) static const uint32_t* runAnd(char* base, const uint32_t* p, uint32_t n) {
    for (uint32_t i = 0; i < n; i++, p += 3) { const size_t d = p[0], a = p[1], b = p[2]; for (int v = 0; v < VW; v++) STV(d, v, _mm256_and_si256(LDV(a, v), LDV(b, v))); }
    return p;
}
template <int VW> __attribute__((noinline)) static const uint32_t* runAndn(char* base, const uint32_t* p, uint32_t n) {
    for (uint32_t i = 0; i < n; i++, p += 3) { const size_t d = p[0], a = p[1], b = p[2]; for (int v = 0; v < VW; v++) STV(d, v, _mm256_andnot_si256(LDV(a, v), LDV(b, v))); }
    return p;
}
template <int VW> __attribute__((noinline)) static const uint32_t* runOr(char* base, const uint32_t* p, uint32_t n) {
    for (uint32_t i = 0; i < n; i++, p += 3) { const size_t d = p[0], a = p[1], b = p[2]; for (int v = 0; v < VW; v++) STV(d, v, _mm256_or_si256(LDV(a, v), LDV(b, v))); }
    return p;
}
template <int VW> __attribute__((noinline)) static const uint32_t* runXor(char* base, const uint32_t* p, uint32_t n) {
    for (uint32_t i = 0; i < n; i++, p += 3) { const size_t d = p[0], a = p[1], b = p[2]; for (int v = 0; v < VW; v++) STV(d, v, _mm256_xor_si256(LDV(a, v), LDV(b, v))); }
    return p;
}
template <int VW> __attribute__((noinline)) static const uint32_t* runMux(char* base, const uint32_t* p, uint32_t n) {
    for (uint32_t i = 0; i < n; i++, p += 4) {
        const size_t d = p[0], s = p[1], a = p[2], b = p[3];
        for (int v = 0; v < VW; v++) { const __m256i x = LDV(a, v); STV(d, v, _mm256_xor_si256(x, _mm256_and_si256(_mm256_xor_si256(x, LDV(b, v)), LDV(s, v)))); }
    }
    return p;
}
template <int VW> __attribute__((noinline)) static const uint32_t* runMuxn(char* base, const uint32_t* p, uint32_t n) {
    for (uint32_t i = 0; i < n; i++, p += 4) {
        const size_t d = p[0], s = p[1], a = p[2], b = p[3];
        for (int v = 0; v < VW; v++) { const __m256i x = LDV(a, v); STV(d, v, _mm256_xor_si256(x, _mm256_andnot_si256(_mm256_xor_si256(x, LDV(b, v)), LDV(s, v)))); }
    }
    return p;
}
// AFA cell: A = u & v; x = A ^ b; s = x ^ c; co = (A & b) | (x & c)
template <int VW> __attribute__((noinline)) static const uint32_t* runAfa(char* base, const uint32_t* p, uint32_t n) {
    for (uint32_t i = 0; i < n; i++, p += 6) {
        const size_t ou = p[0], ov = p[1], ob = p[2], oc = p[3], os = p[4], oco = p[5];
        for (int v = 0; v < VW; v++) {
            const __m256i A = _mm256_and_si256(LDV(ou, v), LDV(ov, v));
            const __m256i b = LDV(ob, v), c = LDV(oc, v);
            const __m256i x = _mm256_xor_si256(A, b);
            STV(os, v, _mm256_xor_si256(x, c));
            STV(oco, v, _mm256_or_si256(_mm256_and_si256(A, b), _mm256_and_si256(x, c)));
        }
    }
    return p;
}
// universal op: dst = ((a ^ c) & b) ^ d
template <int VW> __attribute__((noinline)) static const uint32_t* runU(char* base, const uint32_t* p, uint32_t n) {
    for (uint32_t i = 0; i < n; i++, p += 5) {
        const size_t a = p[0], c = p[1], b = p[2], d = p[3], ds = p[4];
        for (int v = 0; v < VW; v++) {
            __m256i x = _mm256_xor_si256(LDV(a, v), LDV(c, v));
            x = _mm256_and_si256(x, LDV(b, v));
            STV(ds, v, _mm256_xor_si256(x, LDV(d, v)));
        }
    }
    return p;
}

struct Ctx {
    int I, T, O, M, NS, nFF;
    uint64_t seed;
    const uint64_t* keys;
    std::vector<uint32_t> oOff, dOff, fOff;      // byte offsets
    std::vector<uint8_t> oInv, dInv;
    int nFFdirect;                                // FFs [0, nFFdirect) can be written in place
    std::vector<std::pair<uint8_t, uint32_t>> runs;
    const uint32_t* prog;
    uint64_t* H;
};

template <int VW>
static void simulateBlocks(const Ctx& cx) {
    const int I = cx.I, T = cx.T, O = cx.O, M = cx.M, NS = cx.NS, nFF = cx.nFF;
    const int BS = 256 * VW;
    const int NB = (M + BS - 1) / BS;
    const size_t SZ = 32 * VW;
    int nth = std::min(NB, omp_get_max_threads());
    if (nth < 1) nth = 1;
#pragma omp parallel num_threads(nth)
    {
        __m256i* vals = (__m256i*)_mm_malloc((size_t)(NS + 1) * SZ, 64);
        __m256i* ffn = (__m256i*)_mm_malloc((size_t)(nFF + 1) * SZ, 64);
        alignas(32) __m256i Hp[64 * VW];
        alignas(32) uint64_t tmp[64];
        uint64_t rs[256 * VW];
        char* base = (char*)vals;
        const __m256i ones = _mm256_set1_epi32(-1);
        const int nDir = cx.nFFdirect;
#pragma omp for schedule(dynamic, 1)
        for (int blk = 0; blk < NB; blk++) {
            memset((void*)vals, 0, (size_t)NS * SZ);
            for (int v = 0; v < VW; v++) vals[VW + v] = ones;
            for (int b = 0; b < 64 * VW; b++) Hp[b] = _mm256_setzero_si256();
            for (int k = 0; k < BS; k++) rs[k] = mix64(cx.seed ^ (uint64_t)((int64_t)blk * BS + k));
            for (int t = 0; t < T; t++) {
                for (int w = 0; w < 4 * VW; w++) {
                    for (int k = 0; k < 64; k++) tmp[k] = sm_next(rs[w * 64 + k]);
                    transpose64(tmp);
                    for (int i = 0; i < I && i < 64; i++) memcpy((char*)&vals[(size_t)(2 + i) * VW] + 8 * w, &tmp[i], 8);
                }
                const uint32_t* p = cx.prog;
                for (const auto& rn : cx.runs) {
                    switch (rn.first) {
                        case K_AND: p = runAnd<VW>(base, p, rn.second); break;
                        case K_ANDN: p = runAndn<VW>(base, p, rn.second); break;
                        case K_OR: p = runOr<VW>(base, p, rn.second); break;
                        case K_XOR: p = runXor<VW>(base, p, rn.second); break;
                        case K_MUX: p = runMux<VW>(base, p, rn.second); break;
                        case K_MUXN: p = runMuxn<VW>(base, p, rn.second); break;
                        case K_AFA: p = runAfa<VW>(base, p, rn.second); break;
                        default: p = runU<VW>(base, p, rn.second); break;
                    }
                }
                const uint64_t* kt = cx.keys + (size_t)t * O;
                for (int j = 0; j < O; j++) {
                    const size_t oo = cx.oOff[j];
                    const bool inv = cx.oInv[j];
                    for (int v = 0; v < VW; v++) {
                        __m256i w = LDV(oo, v);
                        if (inv) w = _mm256_xor_si256(w, ones);
                        uint64_t K = kt[j];
                        while (K) {
                            int b = __builtin_ctzll(K);
                            Hp[b * VW + v] = _mm256_xor_si256(Hp[b * VW + v], w);
                            K &= K - 1;
                        }
                    }
                }
                // flip-flop update: FF-to-FF copies go through a buffer, everything else in place
                for (int q = nDir; q < nFF; q++) {
                    const size_t so = cx.dOff[q];
                    const bool inv = cx.dInv[q];
                    for (int v = 0; v < VW; v++) { __m256i w = LDV(so, v); if (inv) w = _mm256_xor_si256(w, ones); ffn[(size_t)q * VW + v] = w; }
                }
                for (int q = 0; q < nDir; q++) {
                    const size_t so = cx.dOff[q], fo = cx.fOff[q];
                    if (cx.dInv[q]) { for (int v = 0; v < VW; v++) STV(fo, v, _mm256_xor_si256(LDV(so, v), ones)); }
                    else { for (int v = 0; v < VW; v++) STV(fo, v, LDV(so, v)); }
                }
                for (int q = nDir; q < nFF; q++) {
                    const size_t fo = cx.fOff[q];
                    for (int v = 0; v < VW; v++) STV(fo, v, ffn[(size_t)q * VW + v]);
                }
            }
            for (int w = 0; w < 4 * VW; w++) {
                for (int b = 0; b < 64; b++) memcpy(&tmp[b], (const char*)&Hp[b * VW] + 8 * w, 8);
                transpose64(tmp);
                for (int k = 0; k < 64; k++) {
                    int64_t m = (int64_t)blk * BS + w * 64 + k;
                    if (m < M) cx.H[m] = tmp[k];
                }
            }
        }
        _mm_free(vals);
        _mm_free(ffn);
    }
}

#ifndef WIN0
#define WIN0 4096
#endif

struct Sched {
    std::vector<int> order;                               // op indices
    std::vector<uint8_t> asU;                             // per position: emitted as universal op
    std::vector<std::pair<uint8_t, uint32_t>> runs;       // (kind, #program ops)
    double cost = 0;
    long long nU = 0;
};

} // namespace

std::vector<uint64_t> simulate(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    std::vector<uint64_t> H((size_t)std::max(M, 0), 0);
    if (M <= 0 || T <= 0 || O <= 0) return H;
#ifdef STATS
    TK0 = omp_get_wtime();
#endif
    // ---------- build simplified network ----------
    Net net;
    net.init(I + F, G);
    const int gb = 2 + I + F;
    std::vector<int> lit((size_t)gb + G, -1);
    lit[0] = 0; lit[1] = 1;
    for (int i = 0; i < I + F; i++) lit[2 + i] = 2 * (1 + i);
    {
        std::vector<int> st;
        st.reserve(4096);
        for (int g0 = 0; g0 < G; g0++) {
            if (lit[gb + g0] >= 0) continue;
            st.push_back(g0);
            while (!st.empty()) {
                int g = st.back();
                int s0 = c.in0[g], s1 = c.in1[g], s2 = c.in2[g];
                uint8_t ty = c.type[g];
                if (lit[s0] < 0) { st.push_back(s0 - gb); continue; }
                if (ty != 6 && lit[s1] < 0) { st.push_back(s1 - gb); continue; }
                if (ty == 7 && lit[s2] < 0) { st.push_back(s2 - gb); continue; }
                int x = lit[s0], y = (ty != 6) ? lit[s1] : 0, r;
                switch (ty) {
                    case 0: r = net.mkAnd(x, y); break;
                    case 1: r = net.mkOr(x, y); break;
                    case 2: r = net.mkXor(x, y); break;
                    case 3: r = net.mkAnd(x, y) ^ 1; break;
                    case 4: r = net.mkOr(x, y) ^ 1; break;
                    case 5: r = net.mkXor(x, y) ^ 1; break;
                    case 6: r = x ^ 1; break;
                    default: r = net.mkMux(x, y, lit[s2]); break;
                }
                lit[gb + g] = r;
                st.pop_back();
            }
        }
    }
    const int NN = (int)net.kind.size();
    const int firstG = 1 + I + F;
    const int ONESN = NN;                 // pseudo node for constant 1
    TICK("netbuild");
    // ---------- full adders -> AFA cells ----------
    // cellOf[n] = cell index if node n is produced by a cell
    std::vector<int> cellOf(NN, -1);
    struct CellD { int u, v, b, c, s, co; };
    std::vector<CellD> cells;
    for (int n = firstG; n < NN; n++) {
        if (net.kind[n] != K_OR || cellOf[n] >= 0) continue;
        for (int sw = 0; sw < 2; sw++) {
            const int p = sw ? net.b[n] : net.a[n], q = sw ? net.a[n] : net.b[n];
            if (p < firstG || q < firstG || net.kind[p] != K_AND || net.kind[q] != K_AND) break;
            const int a = net.a[p], b = net.b[p];
            const int u = net.a[q], w = net.b[q];
            int x = -1, ci = -1;
            if (u >= firstG && net.kind[u] == K_XOR && net.a[u] == a && net.b[u] == b) { x = u; ci = w; }
            else if (w >= firstG && net.kind[w] == K_XOR && net.a[w] == a && net.b[w] == b) { x = w; ci = u; }
            if (x < 0 || ci == a || ci == b) continue;
            const int s = net.find(K_XOR, std::min(x, ci), std::max(x, ci), 0);
            if (s < 0 || cellOf[s] >= 0) continue;
            const int id = (int)cells.size();
            cellOf[s] = cellOf[n] = id;
            int in3[3] = {a, b, ci}, fz = -1;
            for (int z = 0; z < 3; z++)
                if (in3[z] >= firstG && net.kind[in3[z]] == K_AND && cellOf[in3[z]] < 0) { fz = z; break; }
            if (fz >= 0) cells.push_back({net.a[in3[fz]], net.b[in3[fz]], in3[(fz + 1) % 3], in3[(fz + 2) % 3], s, n});
            else cells.push_back({a, ONESN, b, ci, s, n});
            break;
        }
    }
    TICK("fa-detect");
    // ---------- liveness (through cells) ----------
    std::vector<uint8_t> live(NN + 1, 0);
    {
        std::vector<int> st;
        st.reserve(4096);
        auto push = [&](int n) { if (!live[n]) { live[n] = 1; st.push_back(n); } };
        for (int j = 0; j < O; j++) push(lit[c.out[j]] >> 1);
        while (!st.empty()) {
            const int n = st.back(); st.pop_back();
            if (n >= firstG && n < NN) {
                const int ce = cellOf[n];
                if (ce >= 0) { const CellD& cd = cells[ce]; push(cd.u); push(cd.v); push(cd.b); push(cd.c); }
                else { push(net.a[n]); push(net.b[n]); if (net.kind[n] >= K_MUX) push(net.c[n]); }
            } else if (n > I && n < firstG) {
                push(lit[c.d[n - 1 - I]] >> 1);
            }
        }
    }
    std::vector<int> liveFF;
    for (int f = 0; f < F; f++) if (live[1 + I + f]) liveFF.push_back(f);
    const int nFF = (int)liveFF.size();
    // ---------- ops in topological (creation) order ----------
    // op arrays: kind, in[4] (-1 none), out[2] (-1 none)
    std::vector<uint8_t> opKind;
    std::vector<int> opIn, opOut;
    opKind.reserve(NN - firstG); opIn.reserve((size_t)(NN - firstG) * 4); opOut.reserve((size_t)(NN - firstG) * 2);
    {
        std::vector<uint8_t> cellDone(cells.size(), 0);
        for (int n = firstG; n < NN; n++) {
            if (!live[n]) {
                // a dead output of a live cell still needs the cell
                const int ce = cellOf[n];
                if (ce < 0 || cellDone[ce]) continue;
                const CellD& cd = cells[ce];
                if (!live[cd.s] && !live[cd.co]) continue;
            }
            const int ce = cellOf[n];
            if (ce >= 0) {
                if (cellDone[ce]) continue;
                cellDone[ce] = 1;
                const CellD& cd = cells[ce];
                opKind.push_back(K_AFA);
                opIn.push_back(cd.u); opIn.push_back(cd.v); opIn.push_back(cd.b); opIn.push_back(cd.c);
                opOut.push_back(live[cd.s] ? cd.s : -1); opOut.push_back(live[cd.co] ? cd.co : -1);
            } else {
                const uint8_t k = net.kind[n];
                opKind.push_back(k);
                opIn.push_back(net.a[n]); opIn.push_back(net.b[n]); opIn.push_back(k >= K_MUX ? net.c[n] : -1); opIn.push_back(-1);
                opOut.push_back(n); opOut.push_back(-1);
            }
        }
    }
    const int NOPS = (int)opKind.size();
    TICK("ops");
    // ---------- scheduling: typed runs where wide, universal ops where narrow ----------
    std::vector<int> prodOp(NN + 1, -1), cstart(NN + 2, 0), cons, pend0(NOPS, 0);
    for (int i = 0; i < NOPS; i++) { if (opOut[2 * i] >= 0) prodOp[opOut[2 * i]] = i; if (opOut[2 * i + 1] >= 0) prodOp[opOut[2 * i + 1]] = i; }
    for (int i = 0; i < NOPS; i++)
        for (int k = 0; k < 4; k++) { const int u = opIn[4 * i + k]; if (u >= 0 && prodOp[u] >= 0) { pend0[i]++; cstart[u + 1]++; } }
    for (int n = 0; n <= NN; n++) cstart[n + 1] += cstart[n];
    cons.resize(cstart[NN + 1]);
    {
        std::vector<int> cp(cstart.begin(), cstart.end() - 1);
        for (int i = 0; i < NOPS; i++)
            for (int k = 0; k < 4; k++) { const int u = opIn[4 * i + k]; if (u >= 0 && prodOp[u] >= 0) cons[cp[u]++] = i; }
    }
    TICK("csr");
    // cost model in uop slots per op (both vectors of a thread)
    static const double costT[K_NK] = {0, 0, 11, 11, 11, 11, 20, 20, 34, 21};
    static const double costU[K_NK] = {0, 0, 21, 21, 21, 21, 21, 42, 1e9, 21};
    static const int lmin[K_NK] = {0, 0, 18, 18, 18, 18, 200, 9, 6, 0};
    const double RUNCOST = 170;
    auto schedule = [&](int W, Sched& sc) {
        sc.order.clear(); sc.asU.clear(); sc.runs.clear(); sc.cost = 0; sc.nU = 0;
        sc.order.reserve(NOPS); sc.asU.reserve(NOPS);
        std::vector<int> pend(pend0);
        std::vector<uint8_t> entered(NOPS, 0);
        std::vector<int> rq[K_NK];
        size_t rh[K_NK] = {0};
        int p = 0, wc = 0;
        auto refill = [&]() {
            while (wc < W && p < NOPS) {
                const int i = p++; entered[i] = 1; wc++;
                if (pend[i] == 0) rq[opKind[i]].push_back(i);
            }
        };
        auto emit = [&](int i, bool u) {
            sc.order.push_back(i); sc.asU.push_back(u); wc--;
            for (int k = 0; k < 2; k++) {
                const int o = opOut[2 * i + k];
                if (o < 0) continue;
                for (int e = cstart[o]; e < cstart[o + 1]; e++) { const int y = cons[e]; if (--pend[y] == 0 && entered[y]) rq[opKind[y]].push_back(y); }
            }
        };
        while ((int)sc.order.size() < NOPS) {
            refill();
            int best = -1; double bg = 0;
            for (int k = 2; k <= K_AFA; k++) {
                const size_t sz = rq[k].size() - rh[k];
                if ((int)sz < lmin[k]) continue;
                const double g = (k == K_AFA) ? 1e12 + (double)sz : (double)sz * (costU[k] - costT[k]) - RUNCOST;
                if (g > bg) { bg = g; best = k; }
            }
            if (best < 0) {
                size_t simple = 0;
                for (int k = 2; k <= K_MUXN; k++) simple += rq[k].size() - rh[k];
                if (simple == 0) best = K_AFA;   // only cells are ready
            }
            if (best >= 0) {
                uint32_t cnt = 0;
                auto& q = rq[best];
                while (rh[best] < q.size()) {
                    emit(q[rh[best]++], false); cnt++;
                    if (rh[best] == q.size() && wc < W / 2) refill();
                }
                q.clear(); rh[best] = 0;
                sc.runs.push_back({(uint8_t)best, cnt});
                sc.cost += cnt * costT[best] + RUNCOST;
            } else {
                // universal run: everything that is ready, until some typed bucket becomes worthwhile
                uint32_t cnt = 0;
                for (;;) {
                    bool any = false;
                    for (int k = 2; k <= K_MUXN; k++) {
                        auto& q = rq[k];
                        const size_t end = q.size();          // one round: only what is ready now
                        while (rh[k] < end) { emit(q[rh[k]++], true); cnt += (k == K_MUXN) ? 2 : 1; any = true; }
                        if (rh[k] == q.size()) { q.clear(); rh[k] = 0; }
                    }
                    refill();
                    if (!any) break;
                    bool typed = false;
                    for (int k = 2; k <= K_AFA && !typed; k++) if ((int)(rq[k].size() - rh[k]) >= lmin[k]) typed = true;
                    if (typed) break;
                    size_t simple = 0;
                    for (int k = 2; k <= K_MUXN; k++) simple += rq[k].size() - rh[k];
                    if (simple == 0) break;
                }
                if (cnt) {
                    if (!sc.runs.empty() && sc.runs.back().first == K_U) sc.runs.back().second += cnt;
                    else { sc.runs.push_back({(uint8_t)K_U, cnt}); sc.cost += RUNCOST; }
                    sc.cost += cnt * 21.0; sc.nU += cnt;
                }
            }
        }
    };
    Sched sc;
    if (NOPS > 0) {
        schedule(WIN0, sc);
        // a wide random circuit needs a larger look-ahead to find long typed runs
        if (sc.nU * 4 > NOPS) {
            int depth = 0;
            {
                std::vector<int> lev(NN + 1, 0);
                for (int i = 0; i < NOPS; i++) {
                    int l = 0;
                    for (int k = 0; k < 4; k++) { const int u = opIn[4 * i + k]; if (u >= 0) l = std::max(l, lev[u]); }
                    l++;
                    for (int k = 0; k < 2; k++) { const int o = opOut[2 * i + k]; if (o >= 0) lev[o] = l; }
                    depth = std::max(depth, l);
                }
            }
            if ((double)NOPS / depth >= 24.0) {
                Sched sc2;
                schedule(1 << 30, sc2);
                if (sc2.cost < sc.cost * 0.92) std::swap(sc, sc2);
            }
        }
    }
    TICK("schedule");
    // ---------- slots & program ----------
    const int VW = (M > 256 * 8) ? 2 : 1;
    const uint32_t SCALE = 32u * VW;
    std::vector<int> slot(NN + 1, -1);
    slot[0] = 0; slot[ONESN] = 1;
    for (int i = 0; i < I; i++) slot[1 + i] = 2 + i;
    int ns = 2 + I;
    const int DUMMY = ns++;
    for (int f : liveFF) slot[1 + I + f] = ns++;
    std::vector<int> lastUse(NN + 1, -1);
    std::vector<uint8_t> pinned(NN + 1, 0);
    for (int j = 0; j < O; j++) pinned[lit[c.out[j]] >> 1] = 1;
    for (int f : liveFF) pinned[lit[c.d[f]] >> 1] = 1;
    for (int qi = 0; qi < NOPS; qi++) {
        const int i = sc.order[qi];
        for (int k = 0; k < 4; k++) { const int u = opIn[4 * i + k]; if (u >= 0) lastUse[u] = qi; }
    }
    std::vector<uint32_t> prog;
    prog.reserve((size_t)NOPS * 5 + 64);
    {
        std::vector<int> freeS;
        freeS.reserve(4096);
        auto alloc = [&]() { if (!freeS.empty()) { int s = freeS.back(); freeS.pop_back(); return s; } return ns++; };
        const uint32_t Z = 0, ONE = SCALE;
        for (int qi = 0; qi < NOPS; qi++) {
            const int i = sc.order[qi];
            const uint8_t k = opKind[i];
            const int* in = &opIn[4 * i];
            uint32_t so[4];
            for (int z = 0; z < 4; z++) so[z] = in[z] >= 0 ? (uint32_t)slot[in[z]] * SCALE : 0;
            auto release = [&]() {
                for (int z = 0; z < 4; z++) {
                    const int u = in[z];
                    if (u >= firstG && u < NN && !pinned[u] && lastUse[u] == qi) { freeS.push_back(slot[u]); lastUse[u] = -2; }
                }
            };
            if (k == K_AFA) {
                release();
                const int os = opOut[2 * i], oc = opOut[2 * i + 1];
                uint32_t ss = (uint32_t)DUMMY, sco = (uint32_t)DUMMY;
                if (os >= 0) { slot[os] = alloc(); ss = slot[os]; }
                if (oc >= 0) { slot[oc] = alloc(); sco = slot[oc]; }
                prog.push_back(so[0]); prog.push_back(so[1]); prog.push_back(so[2]); prog.push_back(so[3]);
                prog.push_back(ss * SCALE); prog.push_back(sco * SCALE);
                continue;
            }
            const int n = opOut[2 * i];
            const bool u = sc.asU[qi];
            int dst;
            if (u && k == K_MUXN) { dst = alloc(); release(); }
            else { release(); dst = alloc(); }
            slot[n] = dst;
            const uint32_t sd = (uint32_t)dst * SCALE;
            if (!u) {
                prog.push_back(sd); prog.push_back(so[0]); prog.push_back(so[1]);
                if (k >= K_MUX) prog.push_back(so[2]);
            } else {
                auto em = [&](uint32_t a, uint32_t cc, uint32_t b, uint32_t d, uint32_t ds) {
                    prog.push_back(a); prog.push_back(cc); prog.push_back(b); prog.push_back(d); prog.push_back(ds);
                };
                uint32_t sx = so[0], sy = so[1];
                const bool late0 = in[0] > in[1];
                switch (k) {
                    case K_AND: if (late0) std::swap(sx, sy); em(sx, Z, sy, Z, sd); break;
                    case K_ANDN: em(sx, ONE, sy, Z, sd); break;
                    case K_OR: if (late0) std::swap(sx, sy); em(sx, ONE, sy, sx, sd); break;
                    case K_XOR: if (late0) std::swap(sx, sy); em(sx, Z, ONE, sy, sd); break;
                    case K_MUX: em(so[1], so[2], so[0], so[1], sd); break;
                    default: em(so[1], so[2], so[0], so[1], sd); em(sd, so[0], ONE, Z, sd); break;
                }
            }
        }
    }
    TICK("slots");
    Ctx cx;
    cx.I = I; cx.T = T; cx.O = O; cx.M = M; cx.NS = ns; cx.nFF = nFF; cx.seed = c.seed; cx.H = H.data();
    cx.runs.swap(sc.runs); cx.prog = prog.data();
    cx.oOff.resize(O); cx.oInv.resize(O); cx.dOff.resize(nFF); cx.dInv.resize(nFF); cx.fOff.resize(nFF);
    for (int j = 0; j < O; j++) { const int l = lit[c.out[j]]; cx.oOff[j] = (uint32_t)slot[l >> 1] * SCALE; cx.oInv[j] = l & 1; }
    {
        // FFs fed by a non-FF source first (in-place update), FF-to-FF copies last (buffered)
        int q = 0;
        for (int pass = 0; pass < 2; pass++)
            for (int f : liveFF) {
                const int l = lit[c.d[f]];
                const int src = l >> 1;
                const bool fromFF = src > I && src < firstG;
                if ((int)fromFF != pass) continue;
                cx.dOff[q] = (uint32_t)slot[src] * SCALE; cx.dInv[q] = l & 1;
                cx.fOff[q] = (uint32_t)slot[1 + I + f] * SCALE;
                q++;
            }
        int nd = 0;
        for (int f : liveFF) { const int src = lit[c.d[f]] >> 1; if (!(src > I && src < firstG)) nd++; }
        cx.nFFdirect = nd;
    }
    std::vector<uint64_t> keys((size_t)T * O);
    for (size_t i = 0; i < keys.size(); i++) keys[i] = mix64(i);
    cx.keys = keys.data();
#ifdef STATS
    {
        long long kc[K_NK] = {0}, rc[K_NK] = {0};
        for (const auto& rn : cx.runs) { kc[rn.first] += rn.second; rc[rn.first]++; }
        fprintf(stderr, "ops=%d cells=%zu slots=%d VW=%d runs=%zu cost=%.2fM | AND %lld/%lld ANDN %lld/%lld OR %lld/%lld XOR %lld/%lld MUX %lld/%lld MUXN %lld/%lld AFA %lld/%lld U %lld/%lld\n",
                NOPS, cells.size(), ns, VW, cx.runs.size(), sc.cost / 1e6, kc[2], rc[2], kc[3], rc[3], kc[4], rc[4], kc[5], rc[5], kc[6], rc[6], kc[7], rc[7], kc[8], rc[8], kc[9], rc[9]);
    }
#endif
    TICK("pre-sim");
    if (VW == 2) simulateBlocks<2>(cx); else simulateBlocks<1>(cx);
    TICK("end");
    return H;
}
