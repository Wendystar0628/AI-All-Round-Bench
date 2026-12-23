// Bit-sliced AVX2 circuit simulator that compiles the netlist to machine code at run time.
//  * 256 stimuli per vector, one batch per thread.
//  * Inversions are folded into signal polarity; NOT gates and constants disappear.
//  * Wide multiplexer trees over flip-flops (register-file read ports) become per-lane table lookups.
//  * Gates are ordered by a depth-first sort, then values are consumed as early as possible;
//    registers are assigned furthest-next-use and code is generated in parallel chunks.
#include <cstdint>
#include <cstring>
#include <vector>
#include <algorithm>
#include <unordered_map>
#include <memory>
#include <immintrin.h>
#include <omp.h>
#include <windows.h>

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
static inline uint64_t mix64(uint64_t x) { return splitmix64_next(&x); }

// ---------------- netlist ----------------
enum Op : int { OP_AND, OP_ANDN, OP_OR, OP_XOR, OP_MUX, OP_MUXN };
struct Ins { int op, a, b, c; };
struct Gate { int a, b, c, t; };
constexpr int INF = 0x7fffffff;

struct InsList {
    Ins* p = nullptr;
    size_t n = 0;
    void push_back(const Ins& x) { p[n++] = x; }
    size_t size() const { return n; }
    const Ins& back() const { return p[n - 1]; }
    Ins* data() const { return p; }
    Ins& operator[](size_t i) const { return p[i]; }
};
struct Net {
    int I, F, base;              // node ids: 0 const0, 1..I PI, I+1..I+F FF, base.. gates
    InsList ins;
    int mk(int op, int a, int b, int c = -1) { ins.push_back({op, a, b, c}); return (base + (int)ins.size() - 1) << 1; }
    int land(int x, int y) {
        if (x == 0 || y == 0) return 0;
        if (x == 1) return y;
        if (y == 1) return x;
        if (x == y) return x;
        if (x == (y ^ 1)) return 0;
        int ix = x & 1, iy = y & 1, a = x >> 1, b = y >> 1;
        if (!ix && !iy) return mk(OP_AND, a, b);
        if (ix && !iy) return mk(OP_ANDN, a, b);
        if (!ix && iy) return mk(OP_ANDN, b, a);
        return mk(OP_OR, a, b) ^ 1;
    }
    int lor(int x, int y) { return land(x ^ 1, y ^ 1) ^ 1; }
    int lxor(int x, int y) {
        int inv = (x ^ y) & 1, a = x >> 1, b = y >> 1;
        if (a == b) return inv;
        if (a == 0) return (b << 1) | inv;
        if (b == 0) return (a << 1) | inv;
        return mk(OP_XOR, a, b) ^ inv;
    }
    int lmux(int s, int x, int y) {  // s ? y : x
        if (s == 0) return x;
        if (s == 1) return y;
        if (s & 1) { s ^= 1; std::swap(x, y); }
        if (x == y) return x;
        if (x == (y ^ 1)) return lxor(s, x);
        if (x == 0) return land(s, y);
        if (x == 1) return lor(s ^ 1, y);
        if (y == 0) return land(s ^ 1, x);
        if (y == 1) return lor(s, x);
        if ((x >> 1) == (s >> 1)) return x == s ? land(s, y) : lor(s ^ 1, y);
        if ((y >> 1) == (s >> 1)) return y == s ? lor(s, x) : land(s ^ 1, x);
        int op = ((x ^ y) & 1) ? OP_MUXN : OP_MUX;
        return mk(op, s >> 1, x >> 1, y >> 1) ^ (x & 1);
    }
};

// ---------------- register-file read ports (wide MUX trees over sources) ----------------
struct Bank {
    int D, W, B, P, extBase;       // depth, lane word width, columns, ports, first external value
    std::vector<int> leaf;         // rows*W source codes (column padded with zero)
    std::vector<int> sel;          // P*D source codes, index bit 0 first
};

struct TreeInfo { uint64_t selH, leafH; int depth; };

static inline uint64_t hmix(uint64_t a, uint64_t b) { return mix64(a * 0x9E3779B97F4A7C15ULL + b + 0x632BE59BD9B4E019ULL); }

// Finds complete MUX trees (uniform select per level, all leaves and selects are sources).
// Returns the number of external values; sets extOf for every replaced root gate.
static int findBanks(const Circuit& c, std::vector<Bank>& banks, std::vector<std::pair<int,int>>& roots) {
    const int G = c.G, I = c.I, F = c.F, sigBase = I + F + 2;
    int nmux = 0;
    for (int k = 0; k < G; k++) nmux += c.type[k] == 7;
    if (nmux < 2000 || nmux < G / 4) return 0;
    std::vector<int> id(G, -1);  // -1 unknown, -2 invalid, else index into info
    std::vector<uint8_t> absorbed(G, 0);
    std::vector<TreeInfo> info;
    info.reserve(nmux);
    std::vector<int> st;
    const int* p0 = c.in0.data(); const int* p1 = c.in1.data(); const int* p2 = c.in2.data();
    for (int k = 0; k < G; k++) {
        if (c.type[k] != 7 || id[k] != -1) continue;
        st.push_back(k);
        while (!st.empty()) {
            int g = st.back();
            if (id[g] != -1) { st.pop_back(); continue; }
            const int s = p0[g], a = p1[g], b = p2[g];
            if (s >= sigBase) { id[g] = -2; st.pop_back(); continue; }
            bool wait = false, bad = false;
            TreeInfo t[2];
            const int ch[2] = {a, b};
            for (int q = 0; q < 2; q++) {
                int x = ch[q];
                if (x < sigBase) { t[q] = {0, hmix(1, (uint64_t)x), 0}; continue; }
                int h = x - sigBase;
                if (c.type[h] != 7) { bad = true; break; }
                if (id[h] == -1) { st.push_back(h); wait = true; }
                else if (id[h] == -2) { bad = true; break; }
                else t[q] = info[id[h]];
            }
            if (bad) { while (st.back() != g) st.pop_back(); id[g] = -2; st.pop_back(); continue; }
            if (wait) continue;
            if (t[0].depth != t[1].depth || t[0].selH != t[1].selH || t[0].depth >= 12) { id[g] = -2; st.pop_back(); continue; }
            if (a >= sigBase) absorbed[a - sigBase] = 1;
            if (b >= sigBase) absorbed[b - sigBase] = 1;
            id[g] = (int)info.size();
            info.push_back({hmix(t[0].selH, (uint64_t)s), hmix(t[0].leafH, t[1].leafH), t[0].depth + 1});
            st.pop_back();
        }
    }
    auto code = [&](int sig) -> int {  // >=0: flip-flop; <0: -(pi-buffer index)-1
        if (sig >= I + 2) return sig - I - 2;
        const int piw = std::max(I, 64);
        if (sig >= 2) return -(sig - 2) - 1;
        return -(piw + sig) - 1;  // constants sit right after the primary inputs
    };
    int ext = 0;
    for (int D = 5; D <= 12; D++) {
        std::vector<int> rg;
        for (int k = 0; k < G; k++)
            if (id[k] >= 0 && !absorbed[k] && info[id[k]].depth == D) rg.push_back(k);
        if (rg.size() < 64) continue;
        std::unordered_map<uint64_t, int> ports, cols;
        std::vector<int> prep, crep, rp(rg.size()), rc(rg.size());
        for (size_t i = 0; i < rg.size(); i++) {
            const TreeInfo& t = info[id[rg[i]]];
            auto pi_ = ports.emplace(t.selH, (int)prep.size());
            if (pi_.second) prep.push_back(rg[i]);
            auto ci = cols.emplace(t.leafH, (int)crep.size());
            if (ci.second) crep.push_back(rg[i]);
            rp[i] = pi_.first->second; rc[i] = ci.first->second;
        }
        const int P = (int)prep.size(), C = (int)crep.size();
        if ((long long)P * C < 64 || (long long)rg.size() * 4 < (long long)P * C) continue;
        const int rows = 1 << D;
        for (int c0 = 0; c0 < C; c0 += 64) {
            Bank bk;
            bk.D = D; bk.B = std::min(64, C - c0); bk.P = P;
            bk.W = bk.B <= 16 ? 16 : bk.B <= 32 ? 32 : 64;
            bk.extBase = ext;
            bk.leaf.assign((size_t)rows * bk.W, code(0));
            for (int col = 0; col < bk.B; col++) {
                std::vector<int> cur{crep[c0 + col] + sigBase};
                for (int l = 0; l < D; l++) {
                    std::vector<int> nx;
                    nx.reserve(cur.size() * 2);
                    for (int x : cur) { int g = x - sigBase; nx.push_back(p1[g]); nx.push_back(p2[g]); }
                    cur.swap(nx);
                }
                for (int r = 0; r < rows; r++) bk.leaf[(size_t)r * bk.W + col] = code(cur[r]);
            }
            bk.sel.resize((size_t)P * D);
            for (int p = 0; p < P; p++) {
                int g = prep[p];
                for (int j = D - 1; j >= 0; j--) {
                    bk.sel[(size_t)p * D + j] = code(p0[g]);
                    if (j) g = p1[g] - sigBase;
                }
            }
            for (size_t i = 0; i < rg.size(); i++)
                if (rc[i] >= c0 && rc[i] < c0 + bk.B) roots.push_back({rg[i], ext + rp[i] * bk.B + rc[i] - c0});
            ext += P * bk.B;
            banks.push_back(std::move(bk));
        }
    }
    return ext;
}

// bit-matrix transpose of W rows, independently in every W-bit element of the 256-bit vectors
template <int W> static inline void transposeW(__m256i* a) {
    constexpr uint64_t init = W == 64 ? 0x00000000FFFFFFFFULL : W == 32 ? 0x0000FFFF0000FFFFULL
                            : W == 16 ? 0x00FF00FF00FF00FFULL : 0x0F0F0F0F0F0F0F0FULL;
    uint64_t mm = init;
    for (int s = W / 2; s; s >>= 1, mm ^= mm << s) {
        const __m256i m = _mm256_set1_epi64x((long long)mm);
        const __m128i sh = _mm_cvtsi32_si128(s);
        for (int k = 0; k < W; k = (k + s + 1) & ~s) {
            __m256i x = a[k], y = a[k + s];
            if (s == 32) {
                a[k] = _mm256_blend_epi32(x, _mm256_slli_epi64(y, 32), 0xAA);
                a[k + s] = _mm256_blend_epi32(_mm256_srli_epi64(x, 32), y, 0xAA);
            } else if (s == 16) {
                a[k] = _mm256_blend_epi16(x, _mm256_slli_epi32(y, 16), 0xAA);
                a[k + s] = _mm256_blend_epi16(_mm256_srli_epi32(x, 16), y, 0xAA);
            } else {
                __m256i t = _mm256_and_si256(_mm256_xor_si256(_mm256_srl_epi64(x, sh), y), m);
                a[k] = _mm256_xor_si256(x, _mm256_sll_epi64(t, sh));
                a[k + s] = _mm256_xor_si256(y, t);
            }
        }
    }
}

template <int W, class U> static void runBankT(const Bank& b, const __m256i* cur, const __m256i* pi, __m256i* extOut, __m256i* table) {
    const int rows = 1 << b.D;
    auto src = [&](int code) -> __m256i { return code >= 0 ? cur[code] : pi[-code - 1]; };
    U* T = (U*)table;
    for (int r = 0; r < rows; r++) {
        __m256i a[W];
        const int* lf = b.leaf.data() + (size_t)r * W;
        for (int k = 0; k < W; k++) a[k] = src(lf[k]);
        transposeW<W>(a);
        __m256i* dst = table + (size_t)r * W;
        for (int k = 0; k < W; k++) _mm256_store_si256(dst + k, a[k]);
    }
    for (int p = 0; p < b.P; p++) {
        __m256i a[W];
        alignas(32) U res[256];
        const int* sel = b.sel.data() + (size_t)p * b.D;
        constexpr int N = 256 / W;  // position k*N+q holds lane W*q+k
        if (b.D <= 8) {
            // one address byte per lane: lane 8j+k sits at byte 32k+j
            alignas(32) uint8_t addr[256];
            __m256i s8[8];
            for (int k = 0; k < 8; k++) s8[k] = k < b.D ? src(sel[k]) : _mm256_setzero_si256();
            transposeW<8>(s8);
            for (int k = 0; k < 8; k++) _mm256_store_si256((__m256i*)addr + k, s8[k]);
            for (int k = 0; k < W; k++) {
                const uint8_t* ad = addr + (k & 7) * 32 + (k >> 3);
                const int p0 = k * N;
                for (int q = 0; q < N; q++) res[p0 + q] = T[(size_t)ad[q * (W / 8)] * 256 + p0 + q];
            }
        } else {
            alignas(32) U addr[256];
            for (int k = 0; k < b.D; k++) a[k] = src(sel[k]);
            for (int k = b.D; k < W; k++) a[k] = _mm256_setzero_si256();
            transposeW<W>(a);
            for (int k = 0; k < W; k++) _mm256_store_si256((__m256i*)addr + k, a[k]);
            for (int q = 0; q < 256; q++) res[q] = T[(size_t)addr[q] * 256 + q];
        }
        for (int k = 0; k < W; k++) a[k] = _mm256_load_si256((const __m256i*)res + k);
        transposeW<W>(a);
        __m256i* o = extOut + b.extBase + (size_t)p * b.B;
        for (int k = 0; k < b.B; k++) o[k] = a[k];
    }
}
static void runBank(const Bank& b, const __m256i* cur, const __m256i* pi, __m256i* extOut, __m256i* table) {
    if (b.W == 16) runBankT<16, uint16_t>(b, cur, pi, extOut, table);
    else if (b.W == 32) runBankT<32, uint32_t>(b, cur, pi, extOut, table);
    else runBankT<64, uint64_t>(b, cur, pi, extOut, table);
}

// ---------------- code emission ----------------
enum { RCX = 1, RDX = 2, RSI = 6, RDI = 7 };
enum { VPAND = 0xDB, VPANDN = 0xDF, VPOR = 0xEB, VPXOR = 0xEF, VLOAD = 0x6F, VSTORE = 0x7F };

struct Mem { int base; int disp; };

struct Emit {
    uint8_t* p;
    inline void rr(int op, int d, int s1, int s2) {
        if (s2 >= 8 && s1 < 8 && op != VPANDN) std::swap(s1, s2);
        uint32_t w;
        if (s2 < 8) {
            w = 0xC5u | ((uint32_t)(((d < 8) << 7) | ((~s1 & 15) << 3) | 5) << 8) | ((uint32_t)op << 16) | ((uint32_t)(0xC0 | ((d & 7) << 3) | s2) << 24);
            memcpy(p, &w, 4); p += 4;
        } else {
            *p++ = 0xC4;
            *p++ = (uint8_t)(((d < 8) << 7) | 0x40 | 0x01);
            *p++ = (uint8_t)(((~s1 & 15) << 3) | 5);
            *p++ = (uint8_t)op;
            *p++ = (uint8_t)(0xC0 | ((d & 7) << 3) | (s2 & 7));
        }
    }
    inline void rm(int op, int d, int s1, Mem m) {
        uint32_t w = 0xC5u | ((uint32_t)(((d < 8) << 7) | ((~s1 & 15) << 3) | 5) << 8) | ((uint32_t)op << 16);
        bool d8 = (unsigned)(m.disp + 128) < 256;
        w |= (uint32_t)((d8 ? 0x40 : 0x80) | ((d & 7) << 3) | m.base) << 24;
        memcpy(p, &w, 4); p += 4;
        memcpy(p, &m.disp, 4); p += d8 ? 1 : 4;
    }
    inline void load(int d, Mem m) { rm(VLOAD, d, 0, m); }
    inline void store(int s, Mem m) { rm(VSTORE, s, 0, m); }
};

// one block for all compile-time arrays; its pages are faulted in by a helper thread while the sort runs
struct Arena {
    uint8_t* base = nullptr;
    size_t cap = 0, used = 0;
    explicit Arena(size_t n) : cap(n) { base = (uint8_t*)VirtualAlloc(nullptr, n, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE); }
    ~Arena() { if (base) VirtualFree(base, 0, MEM_RELEASE); }
    template <class T> T* get(size_t count) {
        T* p = (T*)(base + used);
        used += (count * sizeof(T) + 63) & ~(size_t)63;
        return p;
    }
    void prefault() {
        for (size_t o = 0; o < cap; o += 4096) __atomic_fetch_add((int*)(base + o), 0, __ATOMIC_RELAXED);
    }
};

struct Plan {
    Net net;
    int F, O, I, base, n, extNode0, piw;
    int* nx;                        // next use per operand (3 per instruction)
    int* first;                     // first use of the result
    Mem* home;                      // per gate instruction
    int* sinkHead;
    std::vector<int> sinkNext;  // sinks per instruction; sink id <F: FF, else output
    std::vector<int> ffLit, outLit;
    int outSlot, onesSlot, zeroSlot, nslots;

    Mem homeOf(int node) const {
        if (node == 0) return {RDI, zeroSlot * 32};
        if (node <= I) return {RCX, (node - 1) * 32};
        if (node < extNode0) return {RSI, (node - 1 - I) * 32};
        if (node < base) return {RCX, (piw + 2 + node - extNode0) * 32};
        return home[node - base];
    }
    Mem sinkMem(int s) const { return s < F ? Mem{RDX, s * 32} : Mem{RDI, (outSlot + s - F) * 32}; }
    int sinkLit(int s) const { return s < F ? ffLit[s] : outLit[s - F]; }
};

constexpr int NREG = 15;  // ymm15 is scratch

struct RegFile {
    int node[NREG];
    int next[NREG];
    uint32_t dirty = 0;
    uint32_t used = 0;
};

static void compileRange(const Plan& P, int lo, int hi, Emit& e) {
    RegFile R;
    for (int i = 0; i < NREG; i++) { R.node[i] = -1; R.next[i] = -1; }
    const Ins* ins = P.net.ins.data();
    const int base = P.base;

    auto find = [&](int node) -> int {
        __m256i k = _mm256_set1_epi32(node);
        alignas(32) int tmp[16];
        for (int i = 0; i < NREG; i++) tmp[i] = R.node[i];
        tmp[15] = -1;
        uint32_t m = (uint32_t)_mm256_movemask_ps(_mm256_castsi256_ps(_mm256_cmpeq_epi32(k, _mm256_load_si256((const __m256i*)tmp)))) |
                     ((uint32_t)_mm256_movemask_ps(_mm256_castsi256_ps(_mm256_cmpeq_epi32(k, _mm256_load_si256((const __m256i*)(tmp + 8))))) << 8);
        return m ? __builtin_ctz(m) : -1;
    };
    // victim: free register or the one used furthest in the future, never in 'lock'
    auto victim = [&](uint32_t lock) -> int {
        uint32_t fr = ~(R.used | lock) & ((1u << NREG) - 1);
        if (fr) return __builtin_ctz(fr);
        int best = -1, bn = -1;
        for (int i = 0; i < NREG; i++) {
            if (lock >> i & 1) continue;
            int v = R.next[i];
            if (v > bn || (v == bn && !(R.dirty >> i & 1))) { bn = v; best = i; }
        }
        return best;
    };
    auto evict = [&](int r) {
        if (R.used >> r & 1) {
            if ((R.dirty >> r & 1) && R.next[r] != INF) e.store(r, P.homeOf(R.node[r]));
            R.used &= ~(1u << r);
            R.dirty &= ~(1u << r);
            R.node[r] = -1;
        }
    };
    auto assign = [&](int r, int node, int next, bool dirty) {
        R.node[r] = node; R.next[r] = next; R.used |= 1u << r;
        if (dirty) R.dirty |= 1u << r; else R.dirty &= ~(1u << r);
    };
    auto release = [&](int r) { R.used &= ~(1u << r); R.dirty &= ~(1u << r); R.node[r] = -1; };
    // try to bring an operand into a register (if worthwhile or forced)
    auto bring = [&](int node, int next, uint32_t lock, bool force) -> int {
        int v = victim(lock);
        if (!force) {
            if (next == INF) return -1;
            if ((R.used >> v & 1) && R.next[v] <= next) return -1;
        }
        evict(v);
        e.load(v, P.homeOf(node));
        assign(v, node, next, false);
        return v;
    };

    for (int i = lo; i < hi; i++) {
        const Ins& in = ins[i];
        const int* nx = P.nx + 3 * (size_t)i;
        const int self = base + i;
        int d;
        if (in.op <= OP_XOR) {
            int x = in.a, y = in.b, nxa = nx[0], nxb = nx[1];
            int rx = find(x), ry = find(y);
            uint32_t lock = 0;
            if (rx >= 0) lock |= 1u << rx;
            if (ry >= 0) lock |= 1u << ry;
            if (in.op == OP_ANDN) {
                if (rx < 0) { rx = bring(x, nxa, lock, true); lock |= 1u << rx; }
                if (ry < 0) { ry = bring(y, nxb, lock, false); if (ry >= 0) lock |= 1u << ry; }
            } else {
                if (rx < 0) { rx = bring(x, nxa, lock, false); if (rx >= 0) lock |= 1u << rx; }
                if (ry < 0) { ry = bring(y, nxb, lock, false); if (ry >= 0) lock |= 1u << ry; }
                if (rx < 0 && ry >= 0) { std::swap(x, y); std::swap(rx, ry); std::swap(nxa, nxb); }
                if (rx < 0) { rx = bring(x, nxa, lock, true); lock |= 1u << rx; }
            }
            // update / release operands
            if (nxa == INF) release(rx); else R.next[rx] = nxa;
            if (ry >= 0) { if (nxb == INF) release(ry); else R.next[ry] = nxb; }
            d = victim(0);
            // an operand register chosen as destination is stored first (if needed); value stays readable
            evict(d);
            static const int opc[4] = {VPAND, VPANDN, VPOR, VPXOR};
            if (ry >= 0) e.rr(opc[in.op], d, rx, ry);
            else e.rm(opc[in.op], d, rx, P.homeOf(y));
        } else {
            int s = in.a, a = in.b, b = in.c;
            int ns = nx[0], na = nx[1], nb = nx[2];
            int rs = find(s), ra = find(a), rb = find(b);
            uint32_t lock = 0;
            if (rs >= 0) lock |= 1u << rs;
            if (ra >= 0) lock |= 1u << ra;
            if (rb >= 0) lock |= 1u << rb;
            if (ra < 0) { ra = bring(a, na, lock, rb < 0); if (ra >= 0) lock |= 1u << ra; }
            if (rs < 0) { rs = bring(s, ns, lock, false); if (rs >= 0) lock |= 1u << rs; }
            if (rb < 0) { rb = bring(b, nb, lock, false); if (rb >= 0) lock |= 1u << rb; }
            // destination must differ from s and a, may reuse a dying b
            uint32_t keep = 0;
            if (rs >= 0) keep |= 1u << rs;
            if (ra >= 0) keep |= 1u << ra;
            if (rb >= 0) { if (nb == INF) release(rb); else R.next[rb] = nb; }
            if (rs >= 0) R.next[rs] = ns;
            if (ra >= 0) R.next[ra] = na;
            d = victim(keep);
            evict(d);
            if (ra >= 0) {
                if (rb >= 0) e.rr(VPXOR, d, ra, rb); else e.rm(VPXOR, d, ra, P.homeOf(b));
            } else {
                e.rm(VPXOR, d, rb, P.homeOf(a));
            }
            if (in.op == OP_MUX) { if (rs >= 0) e.rr(VPAND, d, d, rs); else e.rm(VPAND, d, d, P.homeOf(s)); }
            else { if (rs >= 0) e.rr(VPANDN, d, d, rs); else e.rm(VPANDN, d, d, P.homeOf(s)); }
            if (ra >= 0) e.rr(VPXOR, d, d, ra); else e.rm(VPXOR, d, d, P.homeOf(a));
            if (rs >= 0 && ns == INF) release(rs);
            if (ra >= 0 && na == INF) release(ra);
        }
        // sinks
        bool stored = false;
        for (int s = P.sinkHead[i]; s >= 0; s = P.sinkNext[s]) {
            Mem m = P.sinkMem(s);
            if (P.sinkLit(s) & 1) {
                e.rm(VPXOR, 15, d, Mem{RDI, P.onesSlot * 32});
                e.store(15, m);
            } else {
                e.store(d, m);
                const Mem& h = P.home[i];
                if (h.base == m.base && h.disp == m.disp) stored = true;
            }
        }
        if (P.first[i] != INF) assign(d, self, P.first[i], !stored);
    }
    for (int r = 0; r < NREG; r++) evict(r);
}

struct CodeBuf {
    uint8_t* p = nullptr;
    size_t cap = 0;
    void reserve(size_t n) {
        if (n <= cap) return;
        if (p) VirtualFree(p, 0, MEM_RELEASE);
        cap = n + n / 4 + 65536;
        p = (uint8_t*)VirtualAlloc(nullptr, cap, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
    }
};

typedef void (__attribute__((sysv_abi)) *JitFn)(void* slots, const void* cur, void* nxt, const void* pi);

static inline void transpose64(__m256i* a) {
    uint64_t mm = 0x00000000FFFFFFFFULL;
    for (int s = 32; s; s >>= 1, mm ^= mm << s) {
        __m256i m = _mm256_set1_epi64x((long long)mm);
        __m128i sh = _mm_cvtsi32_si128(s);
        for (int k = 0; k < 64; k = (k + s + 1) & ~s) {
            __m256i t = _mm256_and_si256(_mm256_xor_si256(_mm256_srl_epi64(a[k], sh), a[k + s]), m);
            a[k] = _mm256_xor_si256(a[k], _mm256_sll_epi64(t, sh));
            a[k + s] = _mm256_xor_si256(a[k + s], t);
        }
    }
}

}  // namespace

std::vector<uint64_t> simulate(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    std::vector<uint64_t> H(M, 0);
    if (M <= 0) return H;
    const int sigBase = I + F + 2;

    Plan P;
    std::vector<Bank> banks;
    std::vector<std::pair<int,int>> bankRoots;
    const int nExt = findBanks(c, banks, bankRoots);
    const int piw = std::max(I, 64);
    const int piSlots = piw + 2 + nExt;  // primary inputs, two constants, read-port results
    P.I = I; P.F = F; P.O = O; P.extNode0 = I + F + 1; P.base = I + F + 1 + nExt; P.piw = piw;
    Net& net = P.net;
    net.I = I; net.F = F; net.base = P.base;

    Arena arena((size_t)G * 92 + (size_t)(I + F + nExt) * 4 + (1 << 16));
    net.ins.p = arena.get<Ins>((size_t)G + 16);
    int* sortLast = nullptr;
    // ---- topological order (DFS from sinks) with on-the-fly simplification ----
    {
        struct alignas(16) Node { int a, b, c, lit; };
        const size_t nsig = (size_t)sigBase + G;
        Node* nd = (Node*)_mm_malloc((nsig + 1) * sizeof(Node), 4096);
        uint8_t* ty = (uint8_t*)c.type.data();
        const int* p0 = c.in0.data(); const int* p1 = c.in1.data(); const int* p2 = c.in2.data();
        #pragma omp parallel for schedule(static) if (G > 20000)
        for (int k = 0; k < G; k++) {
            int t = ty[k];
            nd[sigBase + k] = {p0[k], t == 6 ? 0 : p1[k], t == 7 ? p2[k] : 0, -1};
        }
        nd[0] = {0, 0, 0, 0};
        nd[1] = {0, 0, 0, 1};
        for (int s = 2; s < sigBase; s++) nd[s] = {0, 0, 0, (s - 1) << 1};
        for (auto& pr : bankRoots) nd[(size_t)sigBase + pr.first].lit = (P.extNode0 + pr.second) << 1;
        sortLast = arena.get<int>(G);
        std::vector<int> st(1 << 16);
        auto visit = [&](int root) {
            if (nd[root].lit >= 0) return;
            int sp = 0;
            st[0] = root;
            while (sp >= 0) {
                if ((size_t)sp + 4 >= st.size()) st.resize(st.size() * 2);
                const int sg = st[sp];
                Node& x = nd[sg];
                if (x.lit >= 0) { sp--; continue; }
                const Node &na = nd[x.a], &nb = nd[x.b], &nc = nd[x.c];
                const int la = na.lit, lb = nb.lit, lc = nc.lit;
                if ((la | lb | lc) < 0) {
                    // prefetch grandchildren of every pending child, then descend
                    if (lc < 0) { st[++sp] = x.c; __builtin_prefetch(&nd[nc.a]); __builtin_prefetch(&nd[nc.b]); }
                    if (lb < 0) { st[++sp] = x.b; __builtin_prefetch(&nd[nb.a]); __builtin_prefetch(&nd[nb.b]); }
                    if (la < 0) { st[++sp] = x.a; __builtin_prefetch(&nd[na.a]); __builtin_prefetch(&nd[na.b]); }
                    continue;
                }
                const size_t before = net.ins.size();
                int r;
                switch (ty[sg - sigBase]) {
                    case 0: r = net.land(la, lb); break;
                    case 1: r = net.lor(la, lb); break;
                    case 2: r = net.lxor(la, lb); break;
                    case 3: r = net.land(la, lb) ^ 1; break;
                    case 4: r = net.lor(la, lb) ^ 1; break;
                    case 5: r = net.lxor(la, lb) ^ 1; break;
                    case 6: r = la ^ 1; break;
                    default: r = net.lmux(la, lb, lc); break;
                }
                if (net.ins.size() != before) {
                    const Ins& e = net.ins.back();
                    const int i = (int)before, bs = net.base;
                    sortLast[i] = -1;
                    if (e.a >= bs) sortLast[e.a - bs] = i;
                    if (e.b >= bs) sortLast[e.b - bs] = i;
                    if (e.op >= OP_MUX && e.c >= bs) sortLast[e.c - bs] = i;
                }
                x.lit = r;
                sp--;
            }
        };
        #pragma omp parallel num_threads(2) if (G > 20000)
        {
            if (omp_get_num_threads() < 2 || omp_get_thread_num() == 0) {
                for (int f = 0; f < F; f++) visit(c.d[f]);
                for (int j = 0; j < O; j++) visit(c.out[j]);
            } else {
                arena.prefault();
            }
        }
        P.ffLit.resize(F);
        P.outLit.resize(O);
        for (int f = 0; f < F; f++) P.ffLit[f] = nd[c.d[f]].lit;
        for (int j = 0; j < O; j++) P.outLit[j] = nd[c.out[j]].lit;
        _mm_free(nd);
    }
    const int n = (int)net.ins.size();
    P.n = n;
    const int base = P.base;

    const int nthreads = std::max(1, omp_get_max_threads());
    #ifndef PARTS
#define PARTS 8
#endif
    const int parts = n > 20000 ? std::min(nthreads, PARTS) : 1;
    // Each part owns the values whose block number falls to it, and walks the program backwards.
    auto forOwned = [&](int part, auto&& fnc) {
        const Ins* ins = net.ins.data();
        for (int i = n - 1; i >= 0; i--) {
            const Ins& in = ins[i];
            const int ops[3] = {in.a, in.b, in.c};
            const int k = in.op >= OP_MUX ? 3 : 2;
            for (int q = 0; q < k; q++) {
                const int x = ops[q];
                if ((int)(((unsigned)x >> 6) % (unsigned)parts) == part) fnc(i, q, x);
            }
        }
    };

    // ---- hoist instructions that end the life of their operands to right after their last input ----
    if (n > 1) {
        const size_t mark = arena.used;
        const int* last = sortLast;
        int* key = arena.get<int>(n);
        int* pos = arena.get<int>(n);
        int* start = arena.get<int>((size_t)n + 1);
        memset(start, 0, ((size_t)n + 1) * 4);
        for (int i = 0; i < n; i++) {
            const Ins& in = net.ins[i];
            const int ops[3] = {in.a, in.b, in.c};
            const int k = in.op >= OP_MUX ? 3 : 2;
            int kills = 0, gates = 0, mk = 0;
            for (int q = 0; q < k; q++) {
                const int x = ops[q] - base;
                if (x >= 0) { gates++; kills += last[x] == i; mk = std::max(mk, key[x]); }
            }
            const int v = (kills && (kills >= 2 || gates == 1)) ? mk : i;
            key[i] = v;
            start[v + 1]++;
        }
        for (int i = 0; i < n; i++) start[i + 1] += start[i];
        for (int i = 0; i < n; i++) pos[i] = start[key[i]]++;
        Ins* ni = arena.get<Ins>(n);
        auto mp = [&](int x) { return x >= base ? base + pos[x - base] : x; };
        #pragma omp parallel for schedule(static) num_threads(parts) if (parts > 1)
        for (int i = 0; i < n; i++) {
            Ins in = net.ins[i];
            in.a = mp(in.a); in.b = mp(in.b);
            if (in.op >= OP_MUX) in.c = mp(in.c);
            ni[pos[i]] = in;
        }
        #pragma omp parallel for schedule(static) num_threads(parts) if (parts > 1)
        for (int i = 0; i < n; i++) net.ins[i] = ni[i];
        arena.used = mark;
        for (int& l : P.ffLit) l = (mp(l >> 1) << 1) | (l & 1);
        for (int& l : P.outLit) l = (mp(l >> 1) << 1) | (l & 1);
    }

    // ---- next use, sinks, homes ----
        std::vector<int> endSinks;
    {
        int* last = arena.get<int>(n);
        int* nu = arena.get<int>((size_t)base + n);
        P.nx = arena.get<int>(3 * (size_t)n);
        P.first = arena.get<int>(n);
        #pragma omp parallel num_threads(parts) if (parts > 1)
        {
            #pragma omp for schedule(static)
            for (int x = 0; x < base + n; x++) nu[x] = INF;
            #pragma omp for schedule(static)
            for (int i = 0; i < n; i++) { last[i] = -1; P.first[i] = INF; }
            #pragma omp for schedule(static, 1)
            for (int part = 0; part < parts; part++) {
                forOwned(part, [&](int i, int q, int x) {
                    const int u = nu[x];
                    P.nx[3 * (size_t)i + q] = u;
                    if (u == INF && x >= base) last[x - base] = i;
                    nu[x] = i;
                });
                // first use of each owned gate value
                for (int i = 0; i < n; i++) {
                    const int x = base + i;
                    if ((int)(((unsigned)x >> 6) % (unsigned)parts) == part) P.first[i] = nu[x];
                }
            }
        }
        P.sinkHead = arena.get<int>(n);
        for (int i = 0; i < n; i++) P.sinkHead[i] = -1;
        P.sinkNext.assign((size_t)F + O, -1);
        for (int s = 0; s < F + O; s++) {
            int l = P.sinkLit(s), node = l >> 1;
            if (node >= base) { P.sinkNext[s] = P.sinkHead[node - base]; P.sinkHead[node - base] = s; }
            else endSinks.push_back(s);
        }
        P.home = arena.get<Mem>(n);
        std::vector<int> freeSlots;
        freeSlots.reserve(1 << 16);
        int perm = 0;
        for (int i = 0; i < n; i++) {
            const Ins& in = net.ins[i];
            const int ops[3] = {in.a, in.b, in.c};
            int k = in.op >= OP_MUX ? 3 : 2;
            for (int q = 0; q < k; q++) {
                int x = ops[q] - base;
                if (x >= 0 && P.nx[3 * (size_t)i + q] == INF && P.home[x].base == RDI) freeSlots.push_back(P.home[x].disp >> 5);
            }
            if (P.first[i] == INF) { P.home[i] = {0, 0}; continue; }
            bool done = false;
            for (int s = P.sinkHead[i]; s >= 0; s = P.sinkNext[s])
                if (s < F && !(P.ffLit[s] & 1)) { P.home[i] = {RDX, s * 32}; done = true; break; }
            if (done) continue;
            int sl;
            if (!freeSlots.empty()) { sl = freeSlots.back(); freeSlots.pop_back(); }
            else sl = perm++;
            P.home[i] = {RDI, sl * 32};
        }
        P.outSlot = perm;
        P.onesSlot = perm + O;
        P.zeroSlot = perm + O + 1;
        P.nslots = perm + O + 2;
    }

    // ---- compile ----
    static CodeBuf code;
    {
        int chunks = n < 20000 ? 1 : std::min(nthreads, 64);
        std::vector<int> bound(chunks + 1);
        for (int k = 0; k <= chunks; k++) bound[k] = (int)((int64_t)n * k / chunks);
        std::vector<size_t> off(chunks + 1, 0);
        for (int k = 0; k < chunks; k++) {
            size_t ns = 0;
            for (int i = bound[k]; i < bound[k + 1]; i++)
                for (int s = P.sinkHead[i]; s >= 0; s = P.sinkNext[s]) ns++;
            off[k + 1] = off[k] + (size_t)(bound[k + 1] - bound[k]) * 80 + ns * 20 + 4096;
        }
        size_t tail = ((size_t)F + O) * 32 + 4096;
        code.reserve(off[chunks] + tail);
        #pragma omp parallel for schedule(static, 1) num_threads(chunks) if (chunks > 1)
        for (int k = 0; k < chunks; k++) {
            Emit e{code.p + off[k]};
            compileRange(P, bound[k], bound[k + 1], e);
            // jump to the next chunk
            *e.p++ = 0xE9;
            int32_t rel = (int32_t)((code.p + off[k + 1]) - (e.p + 4));
            memcpy(e.p, &rel, 4);
        }
        Emit e{code.p + off[chunks]};
        for (int s : endSinks) {
            int l = P.sinkLit(s);
            e.load(15, P.homeOf(l >> 1));
            if (l & 1) e.rm(VPXOR, 15, 15, Mem{RDI, P.onesSlot * 32});
            e.store(15, P.sinkMem(s));
        }
        *e.p++ = 0xC3;
        FlushInstructionCache(GetCurrentProcess(), code.p, (size_t)(e.p - code.p));
    }

    // ---- run ----
    std::vector<uint64_t> mix((size_t)T * O + 1);
    for (size_t k = 0; k < (size_t)T * O; k++) mix[k] = mix64((uint64_t)k);
    const int batches = (M + 255) / 256;
    const int nt = std::min(nthreads, batches);
    const JitFn fn = (JitFn)(void*)code.p;

    #pragma omp parallel num_threads(nt)
    {
        const size_t words = (size_t)P.nslots + 2 * (size_t)F + piSlots + 8;
        size_t tableSlots = 0;
        for (const Bank& bk : banks) tableSlots = std::max(tableSlots, ((size_t)bk.W) << bk.D);
        __m256i* table = tableSlots ? (__m256i*)_mm_malloc(tableSlots * 32, 4096) : nullptr;
        __m256i* mem = (__m256i*)_mm_malloc(words * 32, 4096);
        __m256i* slots = mem;
        __m256i* ff0 = slots + P.nslots;
        __m256i* ff1 = ff0 + F;
        __m256i* pi = ff1 + F;
        memset(mem, 0, words * 32);
        slots[P.onesSlot] = _mm256_set1_epi8(-1);
        pi[piw + 1] = _mm256_set1_epi8(-1);

        #pragma omp for schedule(dynamic, 1)
        for (int b = 0; b < batches; b++) {
            uint64_t st[256];
            for (int l = 0; l < 256; l++) st[l] = mix64(c.seed ^ (uint64_t)(b * 256 + l));
            __m256i acc[64];
            for (int k = 0; k < 64; k++) acc[k] = _mm256_setzero_si256();
            __m256i* cur = ff0;
            __m256i* nxt = ff1;
            memset(cur, 0, (size_t)F * 32);
            for (int t = 0; t < T; t++) {
                {
                    alignas(32) uint64_t r[64][4];
                    for (int l = 0; l < 64; l++)
                        for (int q = 0; q < 4; q++) r[l][q] = splitmix64_next(&st[q * 64 + l]);
                    __m256i a[64];
                    for (int l = 0; l < 64; l++) a[l] = _mm256_load_si256((const __m256i*)r[l]);
                    transpose64(a);
                    for (int k = 0; k < 64; k++) pi[k] = a[k];
                }
                for (const Bank& bk : banks) runBank(bk, cur, pi, pi + piw + 2, table);
                fn(slots, cur, nxt, pi);
                const __m256i* ov = slots + P.outSlot;
                const uint64_t* mx = mix.data() + (size_t)t * O;
                for (int j = 0; j < O; j++) {
                    __m256i v = ov[j];
                    uint64_t bits = mx[j];
                    while (bits) {
                        int k = __builtin_ctzll(bits);
                        bits &= bits - 1;
                        acc[k] = _mm256_xor_si256(acc[k], v);
                    }
                }
                std::swap(cur, nxt);
            }
            transpose64(acc);
            for (int j = 0; j < 64; j++) {
                alignas(32) uint64_t w[4];
                _mm256_store_si256((__m256i*)w, acc[j]);
                for (int q = 0; q < 4; q++) {
                    int m = b * 256 + q * 64 + j;
                    if (m < M) H[m] = w[q];
                }
            }
        }
        _mm_free(mem);
        if (table) _mm_free(table);
    }
    return H;
}
