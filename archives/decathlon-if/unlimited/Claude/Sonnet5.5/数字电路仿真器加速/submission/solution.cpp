// Digital circuit simulator accelerator: bit-sliced (256 stimuli per AVX2 vector) simulation,
// circuit compiled at run time into straight-line AVX2 machine code (JIT) with register allocation.
#include <cstdint>
#include <cstdio>
#include <vector>
#include <cstring>
#include <cstdlib>
#include <algorithm>
#include <atomic>
#include <functional>
#include <unordered_map>
#include <immintrin.h>
#include <omp.h>
#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

#ifndef PARPACK
#define PARPACK 1
#endif

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

#ifdef SIMDEBUG
#include <chrono>
#include <cstdio>
static double dbgNow() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count(); }
#define DBGT(name) do { double t_ = dbgNow(); fprintf(stderr, "[%s] %.2f ms (+%.2f)\n", name, t_ - g_t0, t_ - g_tl); g_tl = t_; } while (0)
static double g_t0, g_tl;
#else
#define DBGT(name) do {} while (0)
#endif

namespace {

typedef uint64_t u64;
typedef int32_t i32;

const u64 GAMMA = 0x9E3779B97F4A7C15ULL;
const u64 MC1 = 0xBF58476D1CE4E5B9ULL;
const u64 MC2 = 0x94D049BB133111EBULL;

inline u64 mix64(u64 x) {
    u64 z = x + GAMMA;
    z = (z ^ (z >> 30)) * MC1;
    z = (z ^ (z >> 27)) * MC2;
    return z ^ (z >> 31);
}

const int INF = 0x7fffffff;

enum { K_AND = 0, K_OR = 1, K_XOR = 2, K_ANDN = 3, K_MUX = 4, K_MUXN = 5 };

// plain malloc'd array without zero initialisation
template <class T>
struct Buf {
    T* p = nullptr;
    size_t n = 0;
    Buf() {}
    explicit Buf(size_t n_) { alloc(n_); }
    Buf(const Buf&) = delete;
    Buf& operator=(const Buf&) = delete;
    void alloc(size_t n_) {
        release();
        n = n_;
        p = (T*)malloc((n_ ? n_ : 1) * sizeof(T) + 64);
    }
    void release() {
        if (p) { free(p); p = nullptr; }
    }
    ~Buf() { release(); }
    inline T& operator[](size_t i) { return p[i]; }
    inline const T& operator[](size_t i) const { return p[i]; }
};

// politely wait in a spin loop (yield now and then so that a descheduled partner thread can make progress)
static inline void spinWait(int& cnt) {
    _mm_pause();
    if (++cnt > 512) {
        cnt = 0;
#ifdef _WIN32
        SwitchToThread();
#endif
    }
}

inline void atomicMax(i32& x, i32 v) {
    std::atomic_ref<i32> r(x);
    i32 cur = r.load(std::memory_order_relaxed);
    while (cur < v && !r.compare_exchange_weak(cur, v, std::memory_order_relaxed)) {}
}
inline void atomicMin(i32& x, i32 v) {
    std::atomic_ref<i32> r(x);
    i32 cur = r.load(std::memory_order_relaxed);
    while (cur > v && !r.compare_exchange_weak(cur, v, std::memory_order_relaxed)) {}
}

// ---------------------------------------------------------------------------------------------
// Read-port multiplexer trees ("TM"): complete binary MUX trees whose leaves and select inputs are primary
// inputs / flip-flops and that share leaves (and selects) with many other trees are evaluated per stimulus lane
// through a lane-major table instead of with bit-sliced MUX gates:
//   tree output(lane) = leaf[ sum_l sel_l(lane) << l ](lane)
// ---------------------------------------------------------------------------------------------
#ifndef TM_MIN_TREES
#define TM_MIN_TREES 256
#endif
#ifndef TM_MIN_G
#define TM_MIN_G 1000
#endif
#ifndef TM_MIN_MUX
#define TM_MIN_MUX 20000
#endif

struct TMRow { int space; int off; };         // space 0: fixed slot area, 1: flip-flop array (current), 2: zero
struct TMRootRef { int gate; int ext; };      // gate replaced by external input number ext
struct TMPlan {
    bool ok = false;
    int k = 0, W = 0, C = 0, P = 0, NG = 0, NS = 0, NQ = 0, X = 0;
    std::vector<int> imgSig, selSig;          // signal number per row (-1 = constant zero)
    std::vector<TMRow> imgRows, selRows;
    std::vector<int> fOff;                    // byte offset of word idx inside a lane's image
    std::vector<TMRootRef> roots;
    int outBase = 0;                          // slot of external input 0 (= number of primary inputs)
    size_t scratchBytes = 0;
};

static void findTM(const Circuit& c, TMPlan& T) {
    const int G = c.G, I = c.I, F = c.F;
    if (G < TM_MIN_G) return;
    const int base = I + F + 2;
    long nm = 0;
#pragma omp parallel for reduction(+ : nm) schedule(static)
    for (int g = 0; g < G; g++) nm += (c.type[g] == 7);
    if (nm < TM_MIN_MUX || nm * 4 < G) return;
    auto isSrc = [&](int s) { return s >= 2 && s < base; };
    std::vector<int8_t> lv(G, -1);
    std::vector<uint8_t> hasPar(G, 0), cf(G, 0);
#pragma omp parallel for schedule(static)
    for (int g = 0; g < G; g++) {
        if (c.type[g] != 7) continue;
        int s = c.in0[g], a = c.in1[g], b = c.in2[g];
        if (!isSrc(s) || a == b) continue;
        if (isSrc(a) && isSrc(b)) { lv[g] = 0; continue; }
        if (a >= base && b >= base && c.type[a - base] == 7 && c.type[b - base] == 7 && c.in0[a - base] == c.in0[b - base]) cf[g] = 1;
    }
    std::vector<int> cand;
    for (int g = 0; g < G; g++)
        if (cf[g]) cand.push_back(g);
    const int nc = (int)cand.size();
    for (int r = 1; r < 9; r++) {
        long cnt = 0;
#pragma omp parallel for reduction(+ : cnt) schedule(static)
        for (int q = 0; q < nc; q++) {
            int g = cand[q];
            if (std::atomic_ref<int8_t>(lv[g]).load(std::memory_order_relaxed) >= 0) continue;
            int a = c.in1[g] - base, b = c.in2[g] - base;
            if (std::atomic_ref<int8_t>(lv[a]).load(std::memory_order_relaxed) == r - 1 &&
                std::atomic_ref<int8_t>(lv[b]).load(std::memory_order_relaxed) == r - 1) {
                std::atomic_ref<int8_t>(lv[g]).store((int8_t)r, std::memory_order_relaxed);
                std::atomic_ref<uint8_t>(hasPar[a]).store(1, std::memory_order_relaxed);
                std::atomic_ref<uint8_t>(hasPar[b]).store(1, std::memory_order_relaxed);
                cnt++;
            }
        }
        if (!cnt) break;
    }
    std::vector<int> roots;
    for (int q = 0; q < nc; q++) {
        int g = cand[q];
        if (lv[g] >= 4 && lv[g] <= 7 && !hasPar[g]) roots.push_back(g);
    }
    const int nr = (int)roots.size();
    if (nr < TM_MIN_TREES) return;
    // extract the select vectors and leaf lists, validate that every level uses one select signal
    std::vector<int> leavesAll((size_t)nr * 256), selAll((size_t)nr * 8);
    std::vector<uint8_t> valid(nr, 0);
    std::vector<u64> hSel(nr), hLeaf(nr);
#pragma omp parallel for schedule(static)
    for (int ri = 0; ri < nr; ri++) {
        const int g0 = roots[ri];
        const int k = lv[g0] + 1;
        int* leaves = &leavesAll[(size_t)ri * 256];
        int* sel = &selAll[(size_t)ri * 8];
        {
            int x = g0;
            for (int l = k - 1; l >= 0; l--) {
                sel[l] = c.in0[x];
                if (l > 0) x = c.in1[x] - base;
            }
        }
        bool ok = true;
        struct Item { int g, level, pos; };
        Item stack[64];
        int sp = 0;
        stack[sp++] = {g0, k - 1, 0};
        while (sp > 0 && ok) {
            Item it = stack[--sp];
            if (c.in0[it.g] != sel[it.level]) { ok = false; break; }
            if (it.level == 0) {
                leaves[it.pos * 2] = c.in1[it.g];
                leaves[it.pos * 2 + 1] = c.in2[it.g];
            } else {
                stack[sp++] = {c.in1[it.g] - base, it.level - 1, it.pos * 2};
                stack[sp++] = {c.in2[it.g] - base, it.level - 1, it.pos * 2 + 1};
            }
        }
        valid[ri] = ok;
        u64 h = 1469598103934665603ULL;
        for (int l = 0; l < k; l++) h = (h ^ (u64)(uint32_t)sel[l]) * 1099511628211ULL;
        hSel[ri] = h;
        h = 1469598103934665603ULL;
        for (int j = 0; j < (1 << k); j++) h = (h ^ (u64)(uint32_t)leaves[j]) * 1099511628211ULL;
        hLeaf[ri] = h;
    }
    // most common height
    int cntK[9] = {0};
    for (int ri = 0; ri < nr; ri++)
        if (valid[ri]) cntK[lv[roots[ri]] + 1]++;
    int kBest = 5;
    for (int k = 5; k <= 8; k++)
        if (cntK[k] > cntK[kBest]) kBest = k;
    if (cntK[kBest] < TM_MIN_TREES) return;
    const int NL = 1 << kBest;
    // ports (distinct select vectors) and classes (distinct leaf lists)
    std::vector<int> portRep, classRep;            // representative root index
    std::unordered_multimap<u64, int> portMap, classMap;
    struct Assign { int gate, port, cls; };
    std::vector<Assign> as;
    as.reserve(nr);
    for (int ri = 0; ri < nr; ri++) {
        if (!valid[ri] || lv[roots[ri]] + 1 != kBest) continue;
        int port = -1, cls = -1;
        auto range = portMap.equal_range(hSel[ri]);
        for (auto it = range.first; it != range.second; ++it) {
            int rep = portRep[it->second];
            if (memcmp(&selAll[(size_t)rep * 8], &selAll[(size_t)ri * 8], sizeof(int) * kBest) == 0) { port = it->second; break; }
        }
        if (port < 0) {
            port = (int)portRep.size();
            portRep.push_back(ri);
            portMap.insert({hSel[ri], port});
        }
        auto range2 = classMap.equal_range(hLeaf[ri]);
        for (auto it = range2.first; it != range2.second; ++it) {
            int rep = classRep[it->second];
            if (memcmp(&leavesAll[(size_t)rep * 256], &leavesAll[(size_t)ri * 256], sizeof(int) * NL) == 0) { cls = it->second; break; }
        }
        if (cls < 0) {
            cls = (int)classRep.size();
            classRep.push_back(ri);
            classMap.insert({hLeaf[ri], cls});
        }
        as.push_back({roots[ri], port, cls});
    }
    const int P = (int)portRep.size(), C = (int)classRep.size();
    if (C > 64 || P > 255 || C < 1) return;
    int W = 8;
    while (W < C) W *= 2;
    // one tree per (port, class); the rest stays ordinary logic
    std::vector<uint8_t> taken((size_t)P * C, 0);
    for (auto& a : as) {
        size_t key = (size_t)a.port * C + a.cls;
        if (taken[key]) continue;
        taken[key] = 1;
        T.roots.push_back({a.gate, a.port * W + a.cls});
    }
    if ((int)T.roots.size() < TM_MIN_TREES) { T.roots.clear(); return; }
    T.k = kBest; T.W = W; T.C = C; T.P = P;
    T.X = P * W;
    const int R = NL * W;
    T.NG = (R + 63) / 64;
    T.NS = (P + 7) / 8;
    T.NQ = (P * W + 63) / 64;
    T.imgSig.assign((size_t)T.NG * 64, -1);
    for (int b = 0; b < C; b++)
        for (int j = 0; j < NL; j++) T.imgSig[(size_t)j * W + b] = leavesAll[(size_t)classRep[b] * 256 + j];
    T.selSig.assign((size_t)T.NS * 64, -1);
    for (int p = 0; p < P; p++)
        for (int l = 0; l < kBest; l++) T.selSig[(size_t)(p >> 3) * 64 + (p & 7) * 8 + l] = selAll[(size_t)portRep[p] * 8 + l];
    T.fOff.resize(NL);
    for (int idx = 0; idx < NL; idx++) {
        long bit = (long)idx * W;
        T.fOff[idx] = (int)((bit >> 6) * 2048 + ((bit & 63) >> 3));
    }
    T.outBase = I;
    T.scratchBytes = ((size_t)T.NG + T.NS + T.NQ) * 2048 + 256;
    T.ok = true;
}

// ---------------------------------------------------------------------------------------------
// Network (after simplification / polarity normalisation)
// ids: [0,I) PI, [I,I+F) FF, [I+F, I+F+n) ops.  literal = id*2 + pol, constants: -2 (0), -1 (1)
// ---------------------------------------------------------------------------------------------
struct Net {
    int I = 0, F = 0, O = 0, n = 0;
    long depthHint = 0;        // depth of the dependency chains (maximum DFS depth)
    Buf<uint8_t> kind;
    Buf<i32> a, b, c;          // operand ids (MUX: a=S, b=A (sel 0), c=B (sel 1))
    std::vector<i32> dLit;     // per FF
    std::vector<i32> oLit;     // per output
};

const i32 GREF = 0x40000000;   // reference to a gate (index = ref - GREF); smaller values are literals
struct Rec {
    i32 r[3];   // input refs
    i32 t;      // gate type
};
struct QE { i32 g, t, r0, r1, r2; };   // a gate whose inputs are all done
#ifndef PARBUILD_MIN
#define PARBUILD_MIN 50000
#endif
const int NIN[8] = {2, 2, 2, 2, 2, 2, 1, 3};

struct Builder {
    const Circuit& c;
    Net& net;
    int I, F, G, base;
    Buf<Rec> rec;
    Buf<i32> litG;
    Buf<u64> vis;
    Buf<i32> stk;
    Buf<QE> xstk;
    struct XEnt { u64 key; i32 val; i32 pad; };
    std::vector<XEnt> xtab;
    int xcount = 0;
    const struct TMPlan* tm;
    int X0 = 0;
    Builder(const Circuit& cc, Net& nn, const struct TMPlan* t) : c(cc), net(nn), tm(t) {}

    // pairs of sources used as the two data inputs of several muxes share a single XOR
    // returns the id of the shared XOR op, or -1 when the pair has not been seen before
    i32 sharedXor(i32 ida, i32 idb) {
        if (ida > idb) std::swap(ida, idb);
        u64 key = ((u64)(uint32_t)ida << 32) | (uint32_t)idb;
        if (xtab.empty()) xtab.assign((size_t)1 << 16, XEnt{~0ULL, -1, 0});
        size_t mask = xtab.size() - 1;
        size_t h = (size_t)((key * 0x9E3779B97F4A7C15ULL) >> 40) & mask;
        for (;;) {
            XEnt& e = xtab[h];
            if (e.key == key) {
                if (e.val >= 0) return e.val;
                i32 l = mk(K_XOR, ida, idb, -1, 0);
                e.val = l >> 1;
                return e.val;
            }
            if (e.key == ~0ULL) {
                if (xcount >= (int)(xtab.size() / 2)) return -1;
                e.key = key;
                e.val = -1;
                xcount++;
                return -1;
            }
            h = (h + 1) & mask;
        }
    }

    inline i32 refOf(int s) const {
        if (s < 0) return 0;
        if (s < 2) return s ? -1 : -2;
        if (s < c.I + 2) return (s - 2) << 1;
        if (s < base) return (s - 2 + X0) << 1;
        return GREF + (s - base);
    }
    inline i32 litOfRef(i32 r) const { return r >= GREF ? litG[r - GREF] : r; }

    inline i32 mk(int kind, i32 a, i32 b, i32 cc, int pol) {
        int i = net.n++;
        net.kind[i] = (uint8_t)kind;
        net.a[i] = a;
        net.b[i] = b;
        net.c[i] = cc;
        return (((I + F + i) << 1) | pol);
    }
    // AND-type: out = ((lx) & (ly)) ^ co with lx,ly already literal (including input flips)
    inline i32 andLit(i32 lx, i32 ly, int co) {
        if (lx < 0) {
            if ((lx & 1) == 0) return -2 ^ co;
            return ly ^ co;
        }
        if (ly < 0) {
            if ((ly & 1) == 0) return -2 ^ co;
            return lx ^ co;
        }
        if (lx == ly) return lx ^ co;
        if ((lx ^ 1) == ly) return -2 ^ co;
        int q1 = lx & 1, q2 = ly & 1;
        i32 X = lx >> 1, Y = ly >> 1;
        if (!q1 && !q2) return mk(K_AND, X, Y, -1, co);
        if (q1 && !q2) return mk(K_ANDN, X, Y, -1, co);
        if (!q1 && q2) return mk(K_ANDN, Y, X, -1, co);
        return mk(K_OR, X, Y, -1, co ^ 1);
    }
    inline i32 xorLit(i32 lx, i32 ly) {
        if (lx < 0) return ly ^ (lx & 1);
        if (ly < 0) return lx ^ (ly & 1);
        if ((lx >> 1) == (ly >> 1)) return -2 ^ ((lx ^ ly) & 1);
        return mk(K_XOR, lx >> 1, ly >> 1, -1, (lx ^ ly) & 1);
    }
    i32 muxLit(i32 s, i32 a, i32 b) {
        // s ? b : a
        if (s < 0) return (s & 1) ? b : a;
        if (a == b) return a;
        if ((a ^ 1) == b) return xorLit(a, s);
        if (a < 0) {
            if ((a & 1) == 0) return andLit(s, b, 0);       // s & b
            return andLit(s, b ^ 1, 1);                       // ~s | b = ~(s & ~b)
        }
        if (b < 0) {
            if ((b & 1) == 0) return andLit(s ^ 1, a, 0);    // ~s & a
            return andLit(s ^ 1, a ^ 1, 1) ^ 0;              // s | a = ~(~s & ~a)
        }
        int sid = s >> 1;
        if (sid == (a >> 1)) {
            if (((s ^ a) & 1) == 0) return andLit(s, b, 0);   // s ? b : s  -> s & b
            return andLit(s, b ^ 1, 1);                        // s ? b : ~s -> ~s | b
        }
        if (sid == (b >> 1)) {
            if (((s ^ b) & 1) == 0) return andLit(s ^ 1, a ^ 1, 1);  // s ? s : a -> s | a
            return andLit(s ^ 1, a, 0);                        // s ? ~s : a -> ~s & a
        }
        if (s & 1) {  // use positive select: swap
            std::swap(a, b);
            s ^= 1;
        }
        int pa = a & 1, pb = b & 1;
        if ((a >> 1) < I + F && (b >> 1) < I + F) {
            i32 x = sharedXor(a >> 1, b >> 1);
            if (x >= 0) {
                // s ? b : a  =  a ^ (s & (a ^ b))
                i32 xl = (x << 1) ^ (pa ^ pb);
                i32 t = andLit(s, xl, 0);
                return xorLit(a, t);
            }
        }
        return mk(pa == pb ? K_MUX : K_MUXN, s >> 1, a >> 1, b >> 1, pa);
    }

    i32 buildGateE(int t, i32 r0, i32 r1, i32 r2) {
        i32 x = litOfRef(r0);
        if (t == 6) return x ^ 1;
        i32 y = litOfRef(r1);
        switch (t) {
            case 0: return andLit(x, y, 0);
            case 1: return andLit(x ^ 1, y ^ 1, 1);
            case 2: return xorLit(x, y);
            case 3: return andLit(x, y, 1);
            case 4: return andLit(x ^ 1, y ^ 1, 0);
            case 5: return xorLit(x, y) ^ 1;
            default: return muxLit(x, y, litOfRef(r2));
        }
    }

    // depth first traversal producing a post order of the gates reachable from the outputs / flip-flop inputs.
    // emit(const QE&) is called for every gate once all of its inputs have been emitted.
    template <class EMIT>
    void traverse(EMIT&& emit) {
        long sp = 0, xp = 0, maxSp = 0;
        i32* S = stk.p;
        QE* X = xstk.p;
        auto isVis = [&](int g) { return (vis.p[g >> 6] >> (g & 63)) & 1; };
        auto root = [&](i32 ref) {
            if (ref < GREF) return;
            int g0 = ref - GREF;
            if (isVis(g0)) return;
            S[sp++] = g0;
            while (sp > 0) {
                if (sp > maxSp) maxSp = sp;
                i32 e = S[--sp];
                if (e >= 0) {
                    if (isVis(e)) continue;
                    vis.p[e >> 6] |= 1ULL << (e & 63);
                    const Rec& R = rec[e];
                    const int t = R.t;
                    X[xp++] = QE{e, t, R.r[0], R.r[1], R.r[2]};
                    S[sp++] = -1;  // exit marker
                    for (int q = NIN[t] - 1; q >= 0; q--) {
                        i32 r = R.r[q];
                        bool gate = r >= GREF;
                        int ch = gate ? r - GREF : 0;
                        bool push = gate & !isVis(ch);
                        S[sp] = ch;
                        sp += push;
                        if (push) _mm_prefetch((const char*)&rec[ch], _MM_HINT_T0);
                    }
                } else {
                    emit(X[--xp]);
                }
            }
        };
        for (int j = 0; j < c.O; j++) root(refOf(c.out[j]));
        for (int f = 0; f < F; f++) root(refOf(c.d[f]));
        maxDepth = maxSp;
    }

    bool helped = false;
    long maxDepth = 0;

    void build(const std::function<void(int, int)>* helper) {
        X0 = (tm && tm->ok) ? tm->X : 0;
        I = c.I + X0; F = c.F; G = c.G;
        base = c.I + c.F + 2;
        net.I = I; net.F = F; net.O = c.O;
        net.n = 0;
        net.kind.alloc((size_t)2 * G + 16);
        net.a.alloc((size_t)2 * G + 16);
        net.b.alloc((size_t)2 * G + 16);
        net.c.alloc((size_t)2 * G + 16);
        rec.alloc(G);
        litG.alloc(G);
        vis.alloc((size_t)G / 64 + 2);
        memset(vis.p, 0, ((size_t)G / 64 + 2) * 8);
        stk.alloc((size_t)3 * G + 16);
        xstk.alloc((size_t)G + 16);
#pragma omp parallel for schedule(static) if (G > 50000)
        for (int g = 0; g < G; g++) {
            Rec& R = rec[g];
            R.r[0] = refOf(c.in0[g]);
            R.r[1] = refOf(c.in1[g]);
            R.r[2] = refOf(c.in2[g]);
            R.t = c.type[g];
        }
        DBGT("b-pack");
        if (X0)
            for (const auto& r : tm->roots) {
                litG[r.gate] = (i32)((c.I + r.ext) << 1);
                vis.p[r.gate >> 6] |= 1ULL << (r.gate & 63);
            }
        auto buildOne = [&](const QE& e) { litG[e.g] = buildGateE(e.t, e.r0, e.r1, e.r2); };
        bool par = G >= PARBUILD_MIN && omp_get_max_threads() >= 3;
        if (!par) {
            traverse(buildOne);
        } else {
            const long RING = 1 << 15;
            Buf<QE> ring(RING);
            std::atomic<long> pubA(0), conA(0);
            std::atomic<int> doneA(0);
            const int NT = std::min(omp_get_max_threads(), 16);
            bool didHelp = false;
#pragma omp parallel num_threads(NT)
            {
                const int tid = omp_get_thread_num();
                const int nt = omp_get_num_threads();
                if (nt < 2) {
                    traverse(buildOne);
                } else if (tid == 0) {
                    long w = 0, conC = 0;
                    int spin = 0;
                    traverse([&](const QE& e) {
                        while (w - conC >= RING) {
                            conC = conA.load(std::memory_order_acquire);
                            if (w - conC >= RING) spinWait(spin);
                        }
                        ring[w & (RING - 1)] = e;
                        w++;
                        if ((w & 127) == 0) pubA.store(w, std::memory_order_release);
                    });
                    pubA.store(w, std::memory_order_release);
                    doneA.store(1, std::memory_order_release);
                } else if (tid == 1) {
                    long r = 0;
                    int spin = 0;
                    for (;;) {
                        long p = pubA.load(std::memory_order_acquire);
                        if (r < p) {
                            while (r < p) {
                                buildOne(ring[r & (RING - 1)]);
                                r++;
                                if ((r & 127) == 0) conA.store(r, std::memory_order_release);
                            }
                            conA.store(r, std::memory_order_release);
                        } else {
                            if (doneA.load(std::memory_order_acquire) && pubA.load(std::memory_order_acquire) == r) break;
                            spinWait(spin);
                        }
                    }
                } else if (helper) {
                    (*helper)(tid - 2, nt - 2);
                    if (tid == 2) didHelp = true;
                }
            }
            helped = didHelp;
        }
        DBGT("b-dfs");
        net.depthHint = maxDepth;
        net.dLit.resize(F);
        for (int f = 0; f < F; f++) net.dLit[f] = litOfRef(refOf(c.d[f]));
        net.oLit.resize(c.O);
        for (int j = 0; j < c.O; j++) net.oLit[j] = litOfRef(refOf(c.out[j]));
    }
};

// ---------------------------------------------------------------------------------------------
// Use analysis
// ---------------------------------------------------------------------------------------------
struct Sink {
    i32 next;
    i32 type;  // 0 = ff next store (idx = ff), 1 = output store (idx = j)
    i32 idx;
    i32 flip;
};

struct Use {
    Buf<i32> cross;     // cross-chunk slot per op or -1
    Buf<i32> rc;        // reference count per op (0 = dead)
    int nCross = 0;
    Buf<i32> sinkHead;
    std::vector<Sink> sinks;
};

// ---------------------------------------------------------------------------------------------
// x86-64 emitter
// ---------------------------------------------------------------------------------------------
const int RAX = 0, RCX = 1, RBX = 3, RBP = 5, RSI = 6, RDI = 7, RDX = 2;
const int SPILL_BASES[5] = {RBX, RAX, RCX, RBP, RSI};
const int NREG = 15;
const int TMP = 15, DSC = 15;

struct Opnd {
    int reg;   // >=0: register
    int base;  // memory base
    int disp;
};

struct Emitter {
    uint8_t* p;
    inline void b(int x) { *p++ = (uint8_t)x; }
    inline void d32(int32_t x) { memcpy(p, &x, 4); p += 4; }
    // VEX.256 instruction: reg field = r, vvvv = v, rm = operand
    inline void vex(int opc, int pp, int r, int v, const Opnd& rm) {
        int B = (rm.reg >= 0) ? (rm.reg >> 3) : 0;
        if (!B) {
            b(0xC5);
            b(((r & 8) ? 0 : 0x80) | ((~v & 15) << 3) | 4 | pp);
        } else {
            b(0xC4);
            b(((r & 8) ? 0 : 0x80) | 0x40 | 0 | 1);
            b(((~v & 15) << 3) | 4 | pp);
        }
        b(opc);
        if (rm.reg >= 0) {
            b(0xC0 | ((r & 7) << 3) | (rm.reg & 7));
        } else if (rm.disp >= -128 && rm.disp <= 127) {
            b(0x40 | ((r & 7) << 3) | rm.base);
            b(rm.disp & 255);
        } else {
            b(0x80 | ((r & 7) << 3) | rm.base);
            d32(rm.disp);
        }
    }
    inline void bin(int opc, int d, int s1, const Opnd& s2) { vex(opc, 1, d, s1, s2); }
    inline void load(int d, int base, int disp) { Opnd m{-1, base, disp}; vex(0x6F, 2, d, 0, m); }
    inline void store(int base, int disp, int s) { Opnd m{-1, base, disp}; vex(0x7F, 2, s, 0, m); }
    inline void load(int d, const Opnd& m) { vex(0x6F, 2, d, 0, m); }
    inline void store(const Opnd& m, int s) { vex(0x7F, 2, s, 0, m); }
};

const int OP_AND = 0xDB, OP_ANDN = 0xDF, OP_OR = 0xEB, OP_XOR = 0xEF;

inline Opnd R(int r) { return Opnd{r, 0, 0}; }

// ---------------------------------------------------------------------------------------------
// Layout of per-thread memory
// ---------------------------------------------------------------------------------------------
struct Layout {
    int I, F, O;
    int offOut, offOnes, offZeros, offCross;
    int fixedSlots;
    long fixedBytes = 0, spillOff = 0, spillCap = 0, ffOff = 0, frameBytes = 0;
};

struct ChunkGen {
    const Net& net;
    const Use& use;
    const Layout& L;
    const std::vector<i32>& ffslot;
    int cb, ce;
    Emitter e;
    int regId[16];
    int regNu[16];
    std::vector<i32> spill;
    std::vector<int> freeSlots;
    std::vector<i32> nuv, nu2v, firstv;   // chunk-local use info (positions >= ce mean "not used in this chunk")
    int nextSlot = 0;
    int maxSlot = 0;
    int I, F;

    ChunkGen(const Net& n_, const Use& u_, const Layout& L_, const std::vector<i32>& ff_, int cb_, int ce_)
        : net(n_), use(u_), L(L_), ffslot(ff_), cb(cb_), ce(ce_) {
        I = net.I; F = net.F;
        for (int i = 0; i < 16; i++) { regId[i] = -1; regNu[i] = INF; }
        spill.assign(ce - cb, -1);
    }

    // backward scan over the chunk. last/last2: per-thread scratch arrays (size I+F+n) filled with INF; restored on exit
    void analyze(i32* last, i32* last2) {
        const int len = ce - cb;
        nuv.assign((size_t)3 * len, INF);
        nu2v.assign((size_t)3 * len, INF);
        firstv.assign(len, INF);
        const int IF = I + F;
        for (int i = ce - 1; i >= cb; i--) {
            if (use.rc[i] == 0) continue;
            firstv[i - cb] = last[IF + i];
            int kind = net.kind[i];
            int m = (kind >= K_MUX) ? 3 : 2;
            int ids[3] = {net.a[i], net.b[i], net.c[i]};
            for (int k = 0; k < m; k++) {
                int v = ids[k];
                i32 lu = last[v];
                nuv[3 * (i - cb) + k] = lu;
                nu2v[3 * (i - cb) + k] = last2[v];
                last2[v] = lu;
                last[v] = i;
            }
        }
        for (int i = cb; i < ce; i++) {
            if (use.rc[i] == 0) continue;
            int kind = net.kind[i];
            int m = (kind >= K_MUX) ? 3 : 2;
            int ids[3] = {net.a[i], net.b[i], net.c[i]};
            for (int k = 0; k < m; k++) { last[ids[k]] = INF; last2[ids[k]] = INF; }
            last[IF + i] = INF;
            last2[IF + i] = INF;
        }
    }

    inline Opnd memOf(int id) const {
        if (id < I) return Opnd{-1, RBX, fixedDisp(id)};
        if (id < I + F) return Opnd{-1, RDI, 32 * ffslot[id - I]};
        int p = id - I - F;
        if (use.cross[p] >= 0) return Opnd{-1, RBX, fixedDisp(L.offCross + use.cross[p])};
        return spillOp(spill[p - cb]);
    }
    inline int fixedDisp(int slot) const { return (int)(32L * slot - L.spillOff - 128); }
    static inline Opnd spillOp(int s) {
        int g = s >> 3;
        if (g < 5) return Opnd{-1, SPILL_BASES[g], 32 * (s & 7) - 128};
        return Opnd{-1, RBX, 32 * s - 128};
    }
    inline int findReg(int id) const {
        for (int r = 0; r < NREG; r++)
            if (regId[r] == id) return r;
        return -1;
    }
    int allocSlot() {
        int s;
        if (!freeSlots.empty()) { s = freeSlots.back(); freeSlots.pop_back(); }
        else { s = nextSlot++; if (nextSlot > maxSlot) maxSlot = nextSlot; }
        return s;
    }
    // Evict the value in register r (store to spill slot when needed). Marks register free.
    void evict(int r) {
        int id = regId[r];
        if (id >= I + F && regNu[r] < ce) {
            int p = id - I - F;
            if (p >= cb && use.cross[p] < 0 && spill[p - cb] < 0) {
                int s = allocSlot();
                spill[p - cb] = s;
                e.store(spillOp(s), r);
            }
        }
        regId[r] = -1;
        regNu[r] = INF;
    }
    // grab a register for a value with next use nuv. protect = mask of registers that must not be taken.
    int grabReg(int nuvv, unsigned protect) {
        for (int r = 0; r < NREG; r++)
            if (regId[r] < 0 && !((protect >> r) & 1)) return r;
        int v = -1, best = -1;
        for (int r = 0; r < NREG; r++) {
            if ((protect >> r) & 1) continue;
            if (regNu[r] > best) { best = regNu[r]; v = r; }
        }
        if (v >= 0 && best > nuvv) { evict(v); return v; }
        return -1;
    }

    void emitSinks(int i, int reg) {
        for (int k = use.sinkHead[i]; k >= 0; k = use.sinks[k].next) {
            const Sink& s = use.sinks[k];
            if (s.type == 0) {
                if (!s.flip) e.store(RDX, 32 * ffslot[s.idx], reg);
            } else {
                e.store(RBX, fixedDisp(L.offOut + s.idx), reg);
            }
        }
    }
    // sinks that need the complemented value; may clobber TMP (and reg when reg == TMP)
    void emitFlipSinks(int i, int reg) {
        bool done = false;
        for (int k = use.sinkHead[i]; k >= 0; k = use.sinks[k].next) {
            const Sink& s = use.sinks[k];
            if (s.type == 0 && s.flip) {
                if (!done) {
                    e.bin(OP_XOR, TMP, reg, Opnd{-1, RBX, fixedDisp(L.offOnes)});
                    done = true;
                }
                e.store(RDX, 32 * ffslot[s.idx], TMP);
            }
        }
    }

    // value of op i is never used: only update the bookkeeping of its operands
    void skipOp(int i) {
        int kind = net.kind[i];
        int m = (kind >= K_MUX) ? 3 : 2;
        int id[3] = {net.a[i], net.b[i], net.c[i]};
        const i32* nu = &nuv[3 * (i - cb)];
        for (int k = 0; k < m; k++) {
            int r = findReg(id[k]);
            if (r >= 0) {
                if (nu[k] >= ce) { regId[r] = -1; regNu[r] = INF; }
                else regNu[r] = nu[k];
            }
        }
        for (int k = 0; k < m; k++) {
            if (nu[k] >= ce && id[k] >= I + F) {
                int p = id[k] - I - F;
                if (p >= cb && p < ce && use.cross[p] < 0 && spill[p - cb] >= 0) {
                    freeSlots.push_back(spill[p - cb]);
                    spill[p - cb] = -1;
                }
            }
        }
    }

    void genOp(int i) {
        if (use.rc[i] == 0) return;  // dead operation
        int kind = net.kind[i];
        int m = (kind >= K_MUX) ? 3 : 2;
        int id[3], nu[3], r[3];
        id[0] = net.a[i]; id[1] = net.b[i]; id[2] = (m == 3) ? net.c[i] : -1;
        const int li = i - cb;
        for (int k = 0; k < m; k++) { nu[k] = nuv[3 * li + k]; r[k] = findReg(id[k]); }
        int fu = firstv[li];
        int cr = use.cross[i];
        bool hasSink = use.sinkHead[i] >= 0;
        if (fu >= ce && cr < 0 && !hasSink) return;  // cannot happen for live ops

        unsigned protect = 0;
        for (int k = 0; k < m; k++) if (r[k] >= 0) protect |= 1u << r[k];
        // promotions
        for (int k = 0; k < m; k++) {
            if (r[k] < 0 && nu[k] < ce && nu2v[3 * li + k] < ce) {
                int g = grabReg(nu[k], protect);
                if (g >= 0) {
                    e.load(g, memOf(id[k]));
                    regId[g] = id[k];
                    regNu[g] = nu[k];
                    r[k] = g;
                    protect |= 1u << g;
                }
            }
        }
        // destination
        unsigned protectD = 0;
        for (int k = 0; k < m; k++) if (r[k] >= 0 && nu[k] < ce) protectD |= 1u << r[k];
        int D = -1;
        bool alloc = false;
        if (fu < ce) {
            // prefer reusing a dying operand register
            for (int k = 0; k < m; k++) {
                if (r[k] >= 0 && nu[k] >= ce) { D = r[k]; break; }
            }
            if (D < 0) D = grabReg(fu, protectD);
            if (D >= 0) alloc = true;
        }
        int Dreg = (D >= 0) ? D : DSC;
        // memory operands descriptors
        Opnd o[3];
        for (int k = 0; k < m; k++) o[k] = (r[k] >= 0) ? R(r[k]) : memOf(id[k]);
        // emit
        if (kind == K_AND || kind == K_OR || kind == K_XOR) {
            int opc = (kind == K_AND) ? OP_AND : (kind == K_OR ? OP_OR : OP_XOR);
            if (r[0] >= 0 && r[1] >= 0) {
                int lo = r[0], hi = r[1];
                if (lo > hi) std::swap(lo, hi);
                e.bin(opc, Dreg, hi, R(lo));
            } else if (r[0] >= 0) {
                e.bin(opc, Dreg, r[0], o[1]);
            } else if (r[1] >= 0) {
                e.bin(opc, Dreg, r[1], o[0]);
            } else {
                e.load(TMP, o[0]);
                e.bin(opc, Dreg, TMP, o[1]);
            }
        } else if (kind == K_ANDN) {
            int x;
            if (r[0] >= 0) x = r[0];
            else { e.load(TMP, o[0]); x = TMP; }
            e.bin(OP_ANDN, Dreg, x, o[1]);
        } else {
            // MUX: S=o[0], A=o[1], B=o[2]
            // T = A ^ B
            if (r[1] >= 0 && r[2] >= 0) {
                int lo = r[1], hi = r[2];
                if (lo > hi) std::swap(lo, hi);
                e.bin(OP_XOR, TMP, hi, R(lo));
            } else if (r[1] >= 0) {
                e.bin(OP_XOR, TMP, r[1], o[2]);
            } else if (r[2] >= 0) {
                e.bin(OP_XOR, TMP, r[2], o[1]);
            } else {
                e.load(TMP, o[1]);
                e.bin(OP_XOR, TMP, TMP, o[2]);
            }
            e.bin(kind == K_MUX ? OP_AND : OP_ANDN, TMP, TMP, o[0]);
            e.bin(OP_XOR, Dreg, TMP, o[1]);
        }
        // sinks and write-through
        emitSinks(i, Dreg);
        if (cr >= 0) e.store(RBX, fixedDisp(L.offCross + cr), Dreg);
        // update operand states
        for (int k = 0; k < m; k++) {
            if (r[k] >= 0) {
                if (nu[k] >= ce) {
                    if (regId[r[k]] == id[k]) { regId[r[k]] = -1; regNu[r[k]] = INF; }
                } else {
                    regNu[r[k]] = nu[k];
                }
            }
        }
        if (alloc) {
            regId[D] = I + F + i;
            regNu[D] = fu;
        } else if (fu < ce) {
            // bypass: store to spill slot
            if (cr < 0) {
                int s = allocSlot();
                spill[i - cb] = s;
                e.store(spillOp(s), Dreg);
            }
        }
        // free spill slots of dead operands
        for (int k = 0; k < m; k++) {
            if (nu[k] >= ce && id[k] >= I + F) {
                int p = id[k] - I - F;
                if (p >= cb && p < ce && use.cross[p] < 0 && spill[p - cb] >= 0) {
                    freeSlots.push_back(spill[p - cb]);
                    spill[p - cb] = -1;
                }
            }
        }
        emitFlipSinks(i, Dreg);
    }

    void run() {
        for (int i = cb; i < ce; i++) genOp(i);
    }
};

// ---------------------------------------------------------------------------------------------
// Compiled program
// ---------------------------------------------------------------------------------------------
typedef void (*JitFn)(void* rbxBase, long count, void* ffCur, void* ffNext);

struct Program {
    Net net;
    Use use;
    Layout L;
    std::vector<i32> ffslot;
    uint8_t* code = nullptr;
    size_t codeCap = 0;
    JitFn fn = nullptr;
    int maxSpill = 0;
    int nPI = 0;
    bool htHelped = false;
    TMPlan tm;
    // output info
    struct OutInfo { int space; int idx; int flip; };  // space: 0 fixed slot idx, 1 ff cur slot idx
    std::vector<OutInfo> outs;
    struct CopyInfo { int f; int space; int idx; int flip; };
    std::vector<CopyInfo> copies;
    ~Program() {
#ifdef _WIN32
        if (code) VirtualFree(code, 0, MEM_RELEASE);
#endif
    }
};

static void emitPrologue(Emitter& e) {
    e.b(0x53); e.b(0x55); e.b(0x56); e.b(0x57);      // push rbx, rbp, rsi, rdi
    e.b(0x48); e.b(0x81); e.b(0xEC); e.d32(0xA0);    // sub rsp, 0xA0
    for (int i = 0; i < 10; i++) {
        int r = 6 + i;
        e.b(0xC5); e.b(((r & 8) ? 0 : 0x80) | 0x78); e.b(0x11); e.b(0x84 | ((r & 7) << 3)); e.b(0x24); e.d32(i * 16);
    }
    e.b(0x48); e.b(0x89); e.b(0xCB);  // mov rbx, rcx
    e.b(0x4C); e.b(0x89); e.b(0xC7);  // mov rdi, r8
    e.b(0x4C); e.b(0x89); e.b(0xCA);  // mov rdx, r9
    e.b(0x48); e.b(0x8D); e.b(0x83); e.d32(256);   // lea rax, [rbx+256]
    e.b(0x48); e.b(0x8D); e.b(0x8B); e.d32(512);   // lea rcx, [rbx+512]
    e.b(0x48); e.b(0x8D); e.b(0xAB); e.d32(768);   // lea rbp, [rbx+768]
    e.b(0x48); e.b(0x8D); e.b(0xB3); e.d32(1024);  // lea rsi, [rbx+1024]
}
static void emitEpilogue(Emitter& e) {
    e.b(0xC5); e.b(0xF8); e.b(0x77);  // vzeroupper
    for (int i = 0; i < 10; i++) {
        int r = 6 + i;
        e.b(0xC5); e.b(((r & 8) ? 0 : 0x80) | 0x78); e.b(0x10); e.b(0x84 | ((r & 7) << 3)); e.b(0x24); e.d32(i * 16);
    }
    e.b(0x48); e.b(0x81); e.b(0xC4); e.d32(0xA0);  // add rsp, 0xA0
    e.b(0x5F); e.b(0x5E); e.b(0x5D); e.b(0x5B); e.b(0xC3);    // pop rdi, rsi, rbp, rbx; ret
}

#ifndef CHUNK_SHIFT
#define CHUNK_SHIFT 10
#endif

static bool compileProgram(const Circuit& c, Program& P, const std::function<void(int, int)>* helper) {
#ifdef SIMDEBUG
    g_t0 = g_tl = dbgNow();
#endif
    Net& net = P.net;
    P.nPI = c.I;
    findTM(c, P.tm);
    DBGT("findTM");
#ifdef TMREPORT
    if (P.tm.ok) fprintf(stderr, "TM ok trees=%zu k=%d W=%d P=%d C=%d\n", P.tm.roots.size(), P.tm.k, P.tm.W, P.tm.P, P.tm.C);
#endif
    {
        Builder bld(c, net, P.tm.ok ? &P.tm : nullptr);
        bld.build(helper);
        P.htHelped = bld.helped;
    }
    DBGT("build");
    const int I = net.I, F = net.F, O = net.O;
    const int n = net.n;
    const int IF = I + F;
    const int CH = 1 << CHUNK_SHIFT;
    const int nchunks = (n + CH - 1) / CH;
    P.ffslot.resize(F);
    for (int f = 0; f < F; f++) P.ffslot[f] = f;

    Use& U = P.use;
    Buf<i32> lastPos(n), ffFirst(F);
    U.rc.alloc(n);
    U.cross.alloc(n);
    U.sinkHead.alloc(n);
#pragma omp parallel for schedule(static) if (n > 100000)
    for (int i = 0; i < n; i++) {
        lastPos[i] = i;
        U.rc[i] = 0;
        U.cross[i] = -1;
        U.sinkHead[i] = -1;
    }
    for (int f = 0; f < F; f++) ffFirst[f] = INF;
    // reference counts (parallel over chunks)
#pragma omp parallel for schedule(dynamic, 4) if (nchunks > 1)
    for (int ch = 0; ch < nchunks; ch++) {
        const int cb = ch << CHUNK_SHIFT, ce = std::min(n, cb + CH);
        for (int i = cb; i < ce; i++) {
            int m = (net.kind[i] >= K_MUX) ? 3 : 2;
            int ids[3] = {net.a[i], net.b[i], net.c[i]};
            for (int k = 0; k < m; k++) {
                int v = ids[k];
                if (v >= IF) std::atomic_ref<i32>(U.rc[v - IF]).fetch_add(1, std::memory_order_relaxed);
            }
        }
    }
    DBGT("usescan0");

    // sinks
    Layout& L = P.L;
    L.I = I; L.F = F; L.O = O;
    L.offOut = I;
    L.offOnes = I + O;
    L.offZeros = I + O + 1;
    L.offCross = I + O + 2;
    P.outs.assign(O, {0, 0, 0});
    P.copies.clear();
    auto addSink = [&](int op, int type, int idx, int flip) {
        Sink s;
        s.type = type; s.idx = idx; s.flip = flip;
        s.next = U.sinkHead[op];
        U.sinkHead[op] = (int)U.sinks.size();
        U.sinks.push_back(s);
        U.rc[op]++;
    };
    for (int f = 0; f < F; f++) {
        i32 l = net.dLit[f];
        if (l < 0) {
            P.copies.push_back({f, 0, (l & 1) ? L.offOnes : L.offZeros, 0});
        } else {
            int id = l >> 1;
            if (id < I) P.copies.push_back({f, 0, id, l & 1});
            else if (id < I + F) P.copies.push_back({f, 1, id - I, l & 1});
            else addSink(id - I - F, 0, f, l & 1);
        }
    }
    for (int j = 0; j < O; j++) {
        i32 l = net.oLit[j];
        if (l < 0) {
            P.outs[j] = {0, (l & 1) ? L.offOnes : L.offZeros, 0};
        } else {
            int id = l >> 1;
            if (id < I) P.outs[j] = {0, id, l & 1};
            else if (id < I + F) P.outs[j] = {1, id - I, l & 1};
            else {
                P.outs[j] = {0, L.offOut + j, l & 1};
                addSink(id - I - F, 1, j, 0);
            }
        }
    }
    // dead operations (rc == 0): cascade backwards
    {
        long zeros = 0;
#pragma omp parallel for schedule(static) reduction(+ : zeros) if (n > 100000)
        for (int i = 0; i < n; i++) zeros += (U.rc[i] == 0);
        if (zeros) {
            for (int i = n - 1; i >= 0; i--) {
                if (U.rc[i] != 0) continue;
                int m = (net.kind[i] >= K_MUX) ? 3 : 2;
                int ids[3] = {net.a[i], net.b[i], net.c[i]};
                for (int k = 0; k < m; k++)
                    if (ids[k] >= IF) U.rc[ids[k] - IF]--;
            }
        }
    }
    DBGT("dead");
    // cross-chunk analysis (parallel over chunks); dead consumers are ignored
#pragma omp parallel for schedule(dynamic, 4) if (nchunks > 1)
    for (int ch = 0; ch < nchunks; ch++) {
        const int cb = ch << CHUNK_SHIFT, ce = std::min(n, cb + CH);
        for (int i = cb; i < ce; i++) {
            if (U.rc[i] == 0) continue;
            int m = (net.kind[i] >= K_MUX) ? 3 : 2;
            int ids[3] = {net.a[i], net.b[i], net.c[i]};
            for (int k = 0; k < m; k++) {
                int v = ids[k];
                if (v >= IF) {
                    int p = v - IF;
                    if (p < cb && lastPos[p] < i) atomicMax(lastPos[p], i);
                } else if (v >= I) {
                    if (ffFirst[v - I] > i) atomicMin(ffFirst[v - I], i);
                }
            }
        }
    }
    DBGT("usescan1");
    // cross slot assignment: exact recycling (slot is free again right after the last use)
    {
        std::vector<i32> cv, freeC;
        cv.reserve(n / 8 + 16);
        for (int p = 0; p < n; p++)
            if ((lastPos[p] >> CHUNK_SHIFT) > (p >> CHUNK_SHIFT)) cv.push_back(p);
        const size_t nc = cv.size();
        std::vector<u64> fr(nc), tmp(nc);
        for (size_t k = 0; k < nc; k++) fr[k] = ((u64)(uint32_t)lastPos[cv[k]] << 32) | (u64)k;
        {
            int bits = 1;
            while ((1LL << bits) <= (long long)n) bits++;
            for (int sh = 32; sh < 32 + bits; sh += 11) {
                size_t cnt[2049];
                memset(cnt, 0, sizeof cnt);
                for (size_t k = 0; k < nc; k++) cnt[((fr[k] >> sh) & 2047) + 1]++;
                for (int q = 0; q < 2048; q++) cnt[q + 1] += cnt[q];
                for (size_t k = 0; k < nc; k++) tmp[cnt[(fr[k] >> sh) & 2047]++] = fr[k];
                fr.swap(tmp);
            }
        }
        int nh = 0;
        size_t fi = 0;
        for (size_t k = 0; k < nc; k++) {
            int p = cv[k];
            while (fi < nc && (int)(fr[fi] >> 32) <= p) { freeC.push_back(U.cross[cv[(uint32_t)fr[fi]]]); fi++; }
            if (!freeC.empty()) { U.cross[p] = freeC.back(); freeC.pop_back(); }
            else U.cross[p] = nh++;
        }
        U.nCross = nh;
    }
    {
        std::vector<std::pair<i32, i32>> order(F);
        for (int f = 0; f < F; f++) order[f] = {ffFirst[f], f};
        std::sort(order.begin(), order.end());
        for (int r = 0; r < F; r++) P.ffslot[order[r].second] = r;
    }
    if (P.tm.ok) {
        auto toRow = [&](int sg) -> TMRow {
            if (sg < 0) return TMRow{2, 0};
            if (sg < c.I + 2) return TMRow{0, 32 * (sg - 2)};
            return TMRow{1, 32 * P.ffslot[sg - c.I - 2]};
        };
        P.tm.imgRows.resize(P.tm.imgSig.size());
        for (size_t q = 0; q < P.tm.imgSig.size(); q++) P.tm.imgRows[q] = toRow(P.tm.imgSig[q]);
        P.tm.selRows.resize(P.tm.selSig.size());
        for (size_t q = 0; q < P.tm.selSig.size(); q++) P.tm.selRows[q] = toRow(P.tm.selSig[q]);
    }
    L.fixedSlots = L.offCross + U.nCross;
    {
        auto up64 = [](long x) { return (x + 63) & ~63L; };
        L.fixedBytes = up64(32L * L.fixedSlots + 64);
        L.spillOff = L.fixedBytes;
        L.spillCap = CH + 8;
        long spillBytes = up64(32L * L.spillCap + 256);
        L.ffOff = L.spillOff + spillBytes;
        long ffBytes = up64(32L * std::max(F, 1) + 64);
        L.frameBytes = L.ffOff + 2 * ffBytes;
    }
    DBGT("usescan");
#ifdef SIMDEBUG
    fprintf(stderr, "n=%d nCross=%d spillcap=%ld frameBytes=%ld\n", n, U.nCross, L.spillCap, L.frameBytes);
#endif

    // code generation per chunk
    struct Buf2 { uint8_t* p = nullptr; size_t size = 0; };
    std::vector<Buf2> bufs(nchunks);
    std::vector<int> maxSlots(nchunks, 0);
    const int NV = IF + n;
#pragma omp parallel if (nchunks > 1)
    {
        std::vector<i32> last(NV, INF), last2(NV, INF);
#pragma omp for schedule(dynamic, 1)
        for (int ch = 0; ch < nchunks; ch++) {
            int cb = ch << CHUNK_SHIFT, ce = std::min(n, cb + CH);
            ChunkGen g(net, U, L, P.ffslot, cb, ce);
            g.analyze(last.data(), last2.data());
            size_t nsk = 0;
            for (int i = cb; i < ce; i++)
                for (int k = U.sinkHead[i]; k >= 0; k = U.sinks[k].next) nsk++;
            size_t bound = (size_t)(ce - cb) * 128 + nsk * 24 + 512;
            uint8_t* bp = (uint8_t*)malloc(bound);
            bufs[ch].p = bp;
            g.e.p = bp;
            g.run();
            bufs[ch].size = (size_t)(g.e.p - bp);
            maxSlots[ch] = g.maxSlot;
        }
    }
    DBGT("codegen");
    size_t total = 512;
    for (auto& b : bufs) total += b.size;
    size_t cap = total + 512;
#ifdef _WIN32
    uint8_t* mem = (uint8_t*)VirtualAlloc(nullptr, cap, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
#else
    uint8_t* mem = nullptr;
#endif
    if (!mem) return false;
    P.code = mem;
    P.codeCap = cap;
    Emitter e;
    e.p = mem;
    emitPrologue(e);
    size_t plen = e.p - mem;
    std::vector<size_t> offs(nchunks + 1);
    offs[0] = plen;
    for (int ch = 0; ch < nchunks; ch++) offs[ch + 1] = offs[ch] + bufs[ch].size;
#pragma omp parallel for schedule(static) if (nchunks > 1)
    for (int ch = 0; ch < nchunks; ch++) {
        memcpy(mem + offs[ch], bufs[ch].p, bufs[ch].size);
        free(bufs[ch].p);
    }
    e.p = mem + offs[nchunks];
    emitEpilogue(e);
    int ms = 0;
    for (int ch = 0; ch < nchunks; ch++) ms = std::max(ms, maxSlots[ch]);
    P.maxSpill = ms;
    if (ms > L.spillCap - 4) return false;
    P.fn = (JitFn)mem;
    DBGT("link");
#ifdef _WIN32
    FlushInstructionCache(GetCurrentProcess(), mem, cap);
#endif
    return true;
}

// ---------------------------------------------------------------------------------------------
// bit matrix transpose of 4 independent 64x64 blocks (rows in a[k], qword q = block q)
// ---------------------------------------------------------------------------------------------
template <int J>
static inline void tstage(__m256i* a, u64 mask) {
    const __m256i m = _mm256_set1_epi64x((long long)mask);
    for (int k = 0; k < 64; k++) {
        if (k & J) continue;
        __m256i x = a[k], y = a[k + J];
        __m256i t = _mm256_and_si256(_mm256_xor_si256(_mm256_srli_epi64(x, J), y), m);
        a[k + J] = _mm256_xor_si256(y, t);
        a[k] = _mm256_xor_si256(x, _mm256_slli_epi64(t, J));
    }
}
static inline void transpose64x4(__m256i* a) {
    tstage<32>(a, 0x00000000FFFFFFFFULL);
    tstage<16>(a, 0x0000FFFF0000FFFFULL);
    tstage<8>(a, 0x00FF00FF00FF00FFULL);
    tstage<4>(a, 0x0F0F0F0F0F0F0F0FULL);
    tstage<2>(a, 0x3333333333333333ULL);
    tstage<1>(a, 0x5555555555555555ULL);
}

static inline __m256i mul64c(__m256i a, __m256i clo, __m256i chi) {
    __m256i p0 = _mm256_mul_epu32(a, clo);
    __m256i ah = _mm256_srli_epi64(a, 32);
    __m256i p1 = _mm256_mul_epu32(ah, clo);
    __m256i p2 = _mm256_mul_epu32(a, chi);
    return _mm256_add_epi64(p0, _mm256_slli_epi64(_mm256_add_epi64(p1, p2), 32));
}

// ---------------------------------------------------------------------------------------------
// TM runtime: per group and cycle, before the compiled code runs
// ---------------------------------------------------------------------------------------------
#ifndef TMSKIP
#define TMSKIP 0
#endif
template <int J>
static inline void bfly(__m256i& x, __m256i& y, __m256i m) {
    __m256i t = _mm256_and_si256(_mm256_xor_si256(_mm256_srli_epi64(x, J), y), m);
    y = _mm256_xor_si256(y, t);
    x = _mm256_xor_si256(x, _mm256_slli_epi64(t, J));
}
// transposes 4 independent 64x64 bit blocks; row r is obtained from load(r) and the result row r goes to store(r, v)
template <class LOAD, class STORE>
static inline void transposeLS(__m256i* tmp, LOAD&& load, STORE&& store) {
    const __m256i m32 = _mm256_set1_epi64x(0x00000000FFFFFFFFLL), m16 = _mm256_set1_epi64x(0x0000FFFF0000FFFFLL),
                  m8 = _mm256_set1_epi64x(0x00FF00FF00FF00FFLL), m4 = _mm256_set1_epi64x(0x0F0F0F0F0F0F0F0FLL),
                  m2 = _mm256_set1_epi64x(0x3333333333333333LL), m1 = _mm256_set1_epi64x(0x5555555555555555LL);
    for (int b = 0; b < 8; b++) {
        __m256i x0 = load(b), x1 = load(8 + b), x2 = load(16 + b), x3 = load(24 + b);
        __m256i x4 = load(32 + b), x5 = load(40 + b), x6 = load(48 + b), x7 = load(56 + b);
        bfly<32>(x0, x4, m32); bfly<32>(x1, x5, m32); bfly<32>(x2, x6, m32); bfly<32>(x3, x7, m32);
        bfly<16>(x0, x2, m16); bfly<16>(x1, x3, m16); bfly<16>(x4, x6, m16); bfly<16>(x5, x7, m16);
        bfly<8>(x0, x1, m8); bfly<8>(x2, x3, m8); bfly<8>(x4, x5, m8); bfly<8>(x6, x7, m8);
        tmp[b] = x0; tmp[8 + b] = x1; tmp[16 + b] = x2; tmp[24 + b] = x3;
        tmp[32 + b] = x4; tmp[40 + b] = x5; tmp[48 + b] = x6; tmp[56 + b] = x7;
    }
    for (int a = 0; a < 8; a++) {
        __m256i* t = tmp + 8 * a;
        __m256i x0 = t[0], x1 = t[1], x2 = t[2], x3 = t[3], x4 = t[4], x5 = t[5], x6 = t[6], x7 = t[7];
        bfly<4>(x0, x4, m4); bfly<4>(x1, x5, m4); bfly<4>(x2, x6, m4); bfly<4>(x3, x7, m4);
        bfly<2>(x0, x2, m2); bfly<2>(x1, x3, m2); bfly<2>(x4, x6, m2); bfly<2>(x5, x7, m2);
        bfly<1>(x0, x1, m1); bfly<1>(x2, x3, m1); bfly<1>(x4, x5, m1); bfly<1>(x6, x7, m1);
        store(8 * a + 0, x0); store(8 * a + 1, x1); store(8 * a + 2, x2); store(8 * a + 3, x3);
        store(8 * a + 4, x4); store(8 * a + 5, x5); store(8 * a + 6, x6); store(8 * a + 7, x7);
    }
}

template <int WB>
static void tmLookup(const TMPlan& T, const uint8_t* img, const uint8_t* selB, uint8_t* outq) {
    const int ppq = 8 / WB;
    const int* fo = T.fOff.data();
    for (int p = 0; p < T.P; p++) {
        const uint8_t* selp = selB + (size_t)(p >> 3) * 2048 + (p & 7);
        uint8_t* outp = outq + (size_t)(p / ppq) * 2048 + (size_t)(p % ppq) * WB;
        for (int pos = 0; pos < 256; pos++) {
            const uint8_t* src = img + fo[selp[pos * 8]] + pos * 8;
            memcpy(outp + pos * 8, src, WB);
        }
    }
}

static void tmRun(const TMPlan& T, uint8_t* scratch, uint8_t* fixed, uint8_t* cur, __m256i* X) {
    alignas(32) static const uint8_t zeros[32] = {0};
    const uint8_t* bases[3] = {fixed, cur, zeros};
    uint8_t* img = scratch;
    uint8_t* selB = img + (size_t)T.NG * 2048;
    uint8_t* outq = selB + (size_t)T.NS * 2048;
    for (int g = 0; g < T.NG; g++) {
        if (TMSKIP & 1) break;
        const TMRow* rows = &T.imgRows[(size_t)g * 64];
        __m256i* dst = (__m256i*)(img + (size_t)g * 2048);
        if (g + 1 < T.NG)
            for (int rr = 0; rr < 64; rr += 2) _mm_prefetch((const char*)(bases[rows[64 + rr].space] + rows[64 + rr].off), _MM_HINT_T0);
        transposeLS(X, [&](int r) { return _mm256_loadu_si256((const __m256i*)(bases[rows[r].space] + rows[r].off)); },
                    [&](int r, __m256i v) { _mm256_store_si256(dst + r, v); });
    }
    for (int g = 0; g < T.NS; g++) {
        if (TMSKIP & 2) break;
        const TMRow* rows = &T.selRows[(size_t)g * 64];
        __m256i* dst = (__m256i*)(selB + (size_t)g * 2048);
        transposeLS(X, [&](int r) { return _mm256_loadu_si256((const __m256i*)(bases[rows[r].space] + rows[r].off)); },
                    [&](int r, __m256i v) { _mm256_store_si256(dst + r, v); });
    }
    if (!(TMSKIP & 4)) switch (T.W) {
        case 8: tmLookup<1>(T, img, selB, outq); break;
        case 16: tmLookup<2>(T, img, selB, outq); break;
        case 32: tmLookup<4>(T, img, selB, outq); break;
        default: tmLookup<8>(T, img, selB, outq); break;
    }
    const int total = T.P * T.W;
    for (int pq = 0; pq < T.NQ; pq++) {
        if (TMSKIP & 8) break;
        const __m256i* src = (const __m256i*)(outq + (size_t)pq * 2048);
        uint8_t* dstBase = fixed + (size_t)32 * (T.outBase + pq * 64);
        const int lim = std::min(64, total - pq * 64);
        transposeLS(X, [&](int r) { return _mm256_load_si256(src + r); },
                    [&](int r, __m256i v) { if (r < lim) _mm256_storeu_si256((__m256i*)(dstBase + 32 * r), v); });
    }
}

struct HashTab {
    int nb = 1;
    Buf<u64> tab;  // [t][kb][256]
};

struct GroupState {
    uint8_t* frame;
    __m256i S[64];
    u64 H[256];
};

static void runUnit(const Circuit& c, const Program& P, const HashTab& HT, int g0, int K, u64* result, uint8_t* mem) {
    const int I = P.net.I, O = P.net.O;
    const int T = c.T;
    const Layout& L = P.L;
    const long FB = L.frameBytes;
    long ffBytes = (L.frameBytes - L.ffOff) / 2;
    std::vector<GroupState*> gs(K);
    __m256i* X = (__m256i*)_aligned_malloc(64 * 32 + 64, 64);
    for (int k = 0; k < K; k++) {
        GroupState* st = (GroupState*)_aligned_malloc(sizeof(GroupState), 64);
        gs[k] = st;
        st->frame = mem + FB * k;
        memset(st->frame, 0, (size_t)32 * (size_t)I);                   // primary input slots (beyond 64 stay 0)
        memset(st->frame + 32L * L.offOnes, 0xFF, 32);
        memset(st->frame + 32L * L.offZeros, 0, 32);
        memset(st->frame + L.ffOff, 0, (size_t)ffBytes);                 // flip-flops start at 0
        memset(st->H, 0, sizeof(st->H));
        long grp = g0 + k;
        for (int kk = 0; kk < 64; kk++) {
            u64 v[4];
            for (int q = 0; q < 4; q++) {
                u64 lane = (u64)grp * 256 + (u64)q * 64 + (u64)kk;
                v[q] = mix64(c.seed ^ lane);
            }
            st->S[kk] = _mm256_set_epi64x((long long)v[3], (long long)v[2], (long long)v[1], (long long)v[0]);
        }
    }
    const __m256i g = _mm256_set1_epi64x((long long)GAMMA);
    const __m256i c1lo = _mm256_set1_epi64x((long long)(MC1 & 0xFFFFFFFFULL)), c1hi = _mm256_set1_epi64x((long long)(MC1 >> 32));
    const __m256i c2lo = _mm256_set1_epi64x((long long)(MC2 & 0xFFFFFFFFULL)), c2hi = _mm256_set1_epi64x((long long)(MC2 >> 32));
    const int nb = HT.nb;
    const int PIn = std::min(P.nPI, 64);
    uint8_t* tmScratch = P.tm.ok ? (uint8_t*)_aligned_malloc(P.tm.scratchBytes, 64) : nullptr;
    JitFn fn = P.fn;
    uint8_t* rbxBase = mem + L.spillOff + 128;
    uint8_t* ffA = mem + L.ffOff;
    uint8_t* ffB = ffA + ffBytes;
    const __m256i ones = _mm256_set1_epi32(-1);
    for (int t = 0; t < T; t++) {
        uint8_t* cur = (t & 1) ? ffB : ffA;
        uint8_t* nxt = (t & 1) ? ffA : ffB;
        // primary inputs
        for (int k = 0; k < K; k++) {
            GroupState* st = gs[k];
            for (int kk = 0; kk < 64; kk++) {
                __m256i s = _mm256_add_epi64(st->S[kk], g);
                st->S[kk] = s;
                __m256i z = _mm256_xor_si256(s, _mm256_srli_epi64(s, 30));
                z = mul64c(z, c1lo, c1hi);
                z = _mm256_xor_si256(z, _mm256_srli_epi64(z, 27));
                z = mul64c(z, c2lo, c2hi);
                z = _mm256_xor_si256(z, _mm256_srli_epi64(z, 31));
                X[kk] = z;
            }
            transpose64x4(X);
            for (int i = 0; i < PIn; i++) _mm256_storeu_si256((__m256i*)(st->frame + 32 * i), X[i]);
        }
        if (tmScratch)
            for (int k = 0; k < K; k++) { tmRun(P.tm, tmScratch, gs[k]->frame, cur + FB * k, X);
#ifdef TMTWICE
 tmRun(P.tm, tmScratch, gs[k]->frame, cur + FB * k, X);
#endif
 }
        fn(rbxBase, K, cur, nxt);
        for (int k = 0; k < K; k++) {
            GroupState* st = gs[k];
            uint8_t* fixed = st->frame;
            uint8_t* curk = cur + FB * k;
            uint8_t* nxtk = nxt + FB * k;
            for (const auto& cp : P.copies) {
                const uint8_t* src = (cp.space == 0) ? (fixed + 32 * cp.idx) : (curk + 32 * P.ffslot[cp.idx]);
                __m256i v = _mm256_loadu_si256((const __m256i*)src);
                if (cp.flip) v = _mm256_xor_si256(v, ones);
                _mm256_storeu_si256((__m256i*)(nxtk + 32 * P.ffslot[cp.f]), v);
            }
            for (int j = 0; j < 64; j++) {
                if (j < O) {
                    const auto& oi = P.outs[j];
                    const uint8_t* src = (oi.space == 0) ? (fixed + 32 * oi.idx) : (curk + 32 * P.ffslot[oi.idx]);
                    __m256i v = _mm256_loadu_si256((const __m256i*)src);
                    if (oi.flip) v = _mm256_xor_si256(v, ones);
                    X[j] = v;
                } else {
                    X[j] = _mm256_setzero_si256();
                }
            }
            transpose64x4(X);
            const u64* tb = &HT.tab[(size_t)t * nb * 256];
            const u64* Xw = (const u64*)X;
            u64* H = st->H;
            for (int kk = 0; kk < 64; kk++) {
                for (int q = 0; q < 4; q++) {
                    u64 w = Xw[4 * kk + q];
                    u64 h = 0;
                    for (int kb = 0; kb < nb; kb++) h ^= tb[kb * 256 + ((w >> (8 * kb)) & 255)];
                    H[q * 64 + kk] ^= h;
                }
            }
        }
    }
    for (int k = 0; k < K; k++) {
        for (int l = 0; l < 256; l++) {
            long m = (long)(g0 + k) * 256 + l;
            if (m < c.M) result[m] = gs[k]->H[l];
        }
        _aligned_free(gs[k]);
    }
    _aligned_free(X);
    if (tmScratch) _aligned_free(tmScratch);
}

static void prepareHashTables(const Circuit& c, HashTab& HT) {
    HT.nb = std::max(1, (std::min(c.O, 64) + 7) / 8);
    HT.tab.alloc((size_t)c.T * HT.nb * 256);
}
// rows t = first, first + step, ...
static void fillHashRows(const Circuit& c, HashTab& HT, int first, int step) {
    const int O = c.O, T = c.T;
    for (int t = first; t < T; t += step) {
        u64 K[64];
        for (int j = 0; j < 64; j++) K[j] = (j < O) ? mix64((u64)t * (u64)O + (u64)j) : 0;
        u64* tb = &HT.tab[(size_t)t * HT.nb * 256];
        for (int kb = 0; kb < HT.nb; kb++) {
            u64* e = tb + kb * 256;
            e[0] = 0;
            for (int v = 1; v < 256; v++) {
                int low = __builtin_ctz(v);
                e[v] = e[v & (v - 1)] ^ K[8 * kb + low];
            }
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Plain (portable) bit-sliced interpreter, 64 stimuli per word. Only used when the JIT cannot be set up.
// ---------------------------------------------------------------------------------------------
static void fallbackSimulate(const Circuit& c, std::vector<uint64_t>& res) {
    Net net;
    {
        Builder bld(c, net, nullptr);
        bld.build(nullptr);
    }
    const int I = net.I, F = net.F, O = net.O, n = net.n, T = c.T;
    const int IF = I + F;
    const int units = (c.M + 63) / 64;
#pragma omp parallel
    {
        std::vector<u64> v((size_t)IF + n + 2, 0), nf(std::max(F, 1), 0);
        std::vector<u64> S(64), H(64);
        auto val = [&](i32 l) -> u64 {
            if (l < 0) return (l & 1) ? ~0ULL : 0ULL;
            return v[l >> 1] ^ ((l & 1) ? ~0ULL : 0ULL);
        };
#pragma omp for schedule(dynamic, 1)
        for (int u = 0; u < units; u++) {
            std::fill(v.begin(), v.end(), 0ULL);
            for (int l = 0; l < 64; l++) {
                S[l] = mix64(c.seed ^ ((u64)u * 64 + (u64)l));
                H[l] = 0;
            }
            for (int t = 0; t < T; t++) {
                u64 r[64];
                for (int l = 0; l < 64; l++) {
                    S[l] += GAMMA;
                    u64 z = S[l];
                    z = (z ^ (z >> 30)) * MC1;
                    z = (z ^ (z >> 27)) * MC2;
                    r[l] = z ^ (z >> 31);
                }
                const int pin = std::min(c.I, 64);
                for (int i = 0; i < pin; i++) {
                    u64 w = 0;
                    for (int l = 0; l < 64; l++) w |= ((r[l] >> i) & 1ULL) << l;
                    v[i] = w;
                }
                for (int i = 0; i < n; i++) {
                    const int kind = net.kind[i];
                    const u64 x = v[net.a[i]], y = v[net.b[i]];
                    u64 o;
                    switch (kind) {
                        case K_AND: o = x & y; break;
                        case K_OR: o = x | y; break;
                        case K_XOR: o = x ^ y; break;
                        case K_ANDN: o = ~x & y; break;
                        case K_MUX: o = y ^ ((y ^ v[net.c[i]]) & x); break;
                        default: o = y ^ (~(y ^ v[net.c[i]]) & x); break;
                    }
                    v[IF + i] = o;
                }
                for (int j = 0; j < O; j++) {
                    u64 w = val(net.oLit[j]);
                    if (!w) continue;
                    const u64 key = mix64((u64)t * (u64)O + (u64)j);
                    for (int l = 0; l < 64; l++)
                        if ((w >> l) & 1ULL) H[l] ^= key;
                }
                for (int f = 0; f < F; f++) nf[f] = val(net.dLit[f]);
                for (int f = 0; f < F; f++) v[I + f] = nf[f];
            }
            for (int l = 0; l < 64; l++) {
                long m = (long)u * 64 + l;
                if (m < c.M) res[m] = H[l];
            }
        }
    }
}

}  // namespace

std::vector<uint64_t> simulate(const Circuit& c) {
    std::vector<uint64_t> res(c.M, 0);
    if (c.M <= 0) return res;
#pragma omp parallel
    {
        volatile int sink = omp_get_thread_num();
        (void)sink;
    }
    Program P;
    HashTab HT;
    prepareHashTables(c, HT);
    std::function<void(int, int)> helperFn = [&](int hid, int nh) { fillHashRows(c, HT, hid, nh); };
#ifdef FORCEFALLBACK
    bool ok = false;
#else
    bool ok = compileProgram(c, P, &helperFn);
#endif
    if (!ok) {
        fallbackSimulate(c, res);
        return res;
    }
    if (!P.htHelped) {
        const int T = c.T;
#pragma omp parallel for schedule(static) if (T > 8)
        for (int t = 0; t < T; t++) fillHashRows(c, HT, t, T + 1);
    }
    DBGT("hashtab");
    int groups = (c.M + 255) / 256;
    const int KU = 1;
    int units = (groups + KU - 1) / KU;
#ifndef MAXTH
#define MAXTH 8
#endif
    int nth = std::min(units, std::min(MAXTH, std::max(1, omp_get_max_threads())));
    // (almost) completely serial dependency chains are latency bound: let hyper-threads fill the gaps
    if (P.net.depthHint * 5 >= (long)P.net.n) nth = std::min(units, std::max(1, omp_get_max_threads()));
#ifdef SIMDEBUG
    fprintf(stderr, "depthHint=%ld n=%d nth=%d\n", P.net.depthHint, P.net.n, nth);
#endif
    const long FB = P.L.frameBytes;
#pragma omp parallel num_threads(nth)
    {
        uint8_t* mem = (uint8_t*)_aligned_malloc((size_t)(FB * KU + 4096), 64);
#pragma omp for schedule(dynamic, 1)
        for (int u = 0; u < units; u++) runUnit(c, P, HT, u * KU, std::min(KU, groups - u * KU), res.data(), mem);
        _aligned_free(mem);
    }
    DBGT("run");
    return res;
}
