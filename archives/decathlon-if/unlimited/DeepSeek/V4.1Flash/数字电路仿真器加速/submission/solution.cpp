// Fast bit-sliced simulator for synchronous sequential circuits.
#include <cstdint>
#include <cstdio>
#include <vector>
#include <cstring>
#include <algorithm>
#include <omp.h>
#include <immintrin.h>
#ifdef _WIN32
#include <windows.h>
#include <malloc.h>
#endif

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
static inline uint64_t mix64(uint64_t x) { return splitmix64_next(&x); }

// ---------------------------------------------------------------- code emitter
struct Emitter {
    uint8_t* base;
    uint8_t* p;
    bool ok;
    Emitter(size_t n) {
        base = (uint8_t*)VirtualAlloc(nullptr, n, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
        p = base;
        ok = (base != nullptr);
    }
    ~Emitter() { if (base) VirtualFree(base, 0, MEM_RELEASE); }
    inline void b(uint8_t x) { *p++ = x; }
    inline void d32(int32_t x) { memcpy(p, &x, 4); p += 4; }
    inline void d8(int8_t x) { *p++ = (uint8_t)x; }
};

// VEX prefix.  reg/v/rm are ymm numbers 0..15.  pp: 0=none 1=66 2=F3 3=F2.
static inline void vex(Emitter& e, int R, int X, int B, int v, int L, int pp) {
    int Rv = ((R >> 3) & 1) ^ 1;
    int Xv = ((X >> 3) & 1) ^ 1;
    int Bv = ((B >> 3) & 1) ^ 1;
    int vf = (~v) & 0xF;
    if (Xv && Bv) {
        e.b(0xC5);
        e.b((uint8_t)((Rv << 7) | (vf << 3) | (L << 2) | pp));
    } else {
        e.b(0xC4);
        e.b((uint8_t)((Rv << 7) | (Xv << 6) | (Bv << 5) | 1));
        e.b((uint8_t)((vf << 3) | (L << 2) | pp));
    }
}
static const int REGNUM[4] = {1, 2, 8, 9};  // rcx, rdx, r8, r9

static inline void eAluMem(Emitter& e, int op, int dst, int v, int baseIdx, int32_t disp) {
    static const uint8_t o[3] = {0xDB, 0xEB, 0xEF};  // and, or, xor
    int bse = REGNUM[baseIdx];
    vex(e, dst, 0, bse, v, 1, 1);
    e.b(o[op]);
    e.b((uint8_t)(0x80 | ((dst & 7) << 3) | (bse & 7)));
    e.d32(disp);
}
static inline void eAluReg(Emitter& e, int op, int dst, int v, int rm) {
    static const uint8_t o[3] = {0xDB, 0xEB, 0xEF};
    vex(e, dst, 0, rm, v, 1, 1);
    e.b(o[op]);
    e.b((uint8_t)(0xC0 | ((dst & 7) << 3) | (rm & 7)));
}
static inline void eAndnMem(Emitter& e, int dst, int v, int baseIdx, int32_t disp) {
    int bse = REGNUM[baseIdx];
    vex(e, dst, 0, bse, v, 1, 1);
    e.b(0xDF);
    e.b((uint8_t)(0x80 | ((dst & 7) << 3) | (bse & 7)));
    e.d32(disp);
}
static inline void eAndnReg(Emitter& e, int dst, int v, int rm) {
    vex(e, dst, 0, rm, v, 1, 1);
    e.b(0xDF);
    e.b((uint8_t)(0xC0 | ((dst & 7) << 3) | (rm & 7)));
}
static inline void eLoadMem(Emitter& e, int dst, int baseIdx, int32_t disp) {
    int bse = REGNUM[baseIdx];
    vex(e, dst, 0, bse, 0, 1, 2);  // vmovdqu
    e.b(0x6F);
    e.b((uint8_t)(0x80 | ((dst & 7) << 3) | (bse & 7)));
    e.d32(disp);
}
static inline void eStoreMem(Emitter& e, int src, int baseIdx, int32_t disp) {
    int bse = REGNUM[baseIdx];
    vex(e, src, 0, bse, 0, 1, 2);  // vmovdqu
    e.b(0x7F);
    e.b((uint8_t)(0x80 | ((src & 7) << 3) | (bse & 7)));
    e.d32(disp);
}
static inline void eStoreStack(Emitter& e, int src, int32_t disp) {
    vex(e, src, 0, 4, 0, 1, 2);
    e.b(0x7F);
    e.b((uint8_t)(0x80 | ((src & 7) << 3) | 4));
    e.b(0x24);
    e.d32(disp);
}
static inline void eLoadStack(Emitter& e, int dst, int32_t disp) {
    vex(e, dst, 0, 4, 0, 1, 2);
    e.b(0x6F);
    e.b((uint8_t)(0x80 | ((dst & 7) << 3) | 4));
    e.b(0x24);
    e.d32(disp);
}
static inline void eSetOnes(Emitter& e, int r) {
    vex(e, r, 0, r, r, 1, 1);
    e.b(0x76);
    e.b((uint8_t)(0xC0 | ((r & 7) << 3) | (r & 7)));
}

static inline void transpose64(uint64_t* a) {
    uint64_t m = 0x00000000FFFFFFFFULL;
    uint64_t t;
    for (int j = 32; j; j >>= 1) {
        for (int k = 0; k < 64; k = (k + j + 1) & ~j) {
            t = ((a[k] >> j) ^ a[k + j]) & m;
            a[k] ^= t << j;
            a[k + j] ^= t;
        }
        m ^= (m << (j >> 1));
    }
}

static void* alignedAlloc(size_t bytes) {
#ifdef _WIN32
    return _aligned_malloc(bytes, 64);
#else
    void* p = nullptr;
    if (posix_memalign(&p, 64, bytes)) return nullptr;
    return p;
#endif
}
static void alignedFree(void* p) {
#ifdef _WIN32
    _aligned_free(p);
#else
    free(p);
#endif
}

// ---------------------------------------------------------------- main entry
std::vector<uint64_t> simulate(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    std::vector<uint64_t> result((size_t)(M > 0 ? M : 0), 0);
    if (M <= 0 || T <= 0) return result;
    const int baseFF = 2 + I;
    const int baseG = 2 + I + F;

    // ---------- producers (distinct gate producers, CSR) ----------
    std::vector<int> pOff((size_t)G + 1, 0);
    std::vector<int> pList;
    pList.reserve((size_t)G * 2);
    for (int k = 0; k < G; k++) {
        int cand[3] = {c.in0[k], (c.type[k] != 6) ? c.in1[k] : -1, (c.type[k] == 7) ? c.in2[k] : -1};
        int lst[3], nl = 0;
        for (int q = 0; q < 3; q++) {
            int s = cand[q];
            if (s >= baseG) {
                int g = s - baseG;
                bool dup = false;
                for (int j = 0; j < nl; j++) if (lst[j] == g) { dup = true; break; }
                if (!dup) lst[nl++] = g;
            }
        }
        if (nl > 1) {
            std::sort(lst, lst + nl);
        }
        for (int j = 0; j < nl; j++) pList.push_back(lst[j]);
        pOff[k + 1] = (int)pList.size();
    }

    // ---------- endpoints ----------
    std::vector<uint8_t> endpoint((size_t)std::max(G, 1), 0);
    std::vector<int> roots;
    roots.reserve((size_t)F + O);
    for (int f = 0; f < F; f++) {
        int s = c.d[f];
        if (s >= baseG) { endpoint[s - baseG] = 1; roots.push_back(s - baseG); }
    }
    for (int j = 0; j < O; j++) {
        int s = c.out[j];
        if (s >= baseG) { endpoint[s - baseG] = 1; roots.push_back(s - baseG); }
    }

    // ---------- DFS topological order (producers first) ----------
    std::vector<int> order;
    order.reserve((size_t)G);
    {
        std::vector<uint8_t> vis((size_t)std::max(G, 1), 0);
        std::vector<int> stk, stki;
        stk.reserve(1024); stki.reserve(1024);
        for (size_t r0 = 0; r0 < roots.size(); r0++) {
            int r = roots[r0];
            if (vis[r]) continue;
            vis[r] = 1; stk.push_back(r); stki.push_back(0);
            while (!stk.empty()) {
                int k = stk.back();
                int off = pOff[k], end = pOff[k + 1];
                int ci = stki.back();
                if (off + ci < end) {
                    stki.back() = ci + 1;
                    int p = pList[off + ci];
                    if (!vis[p]) { vis[p] = 1; stk.push_back(p); stki.push_back(0); }
                } else {
                    order.push_back(k); stk.pop_back(); stki.pop_back();
                }
            }
        }
    }
    const int NO = (int)order.size();

    // ---------- consumer position lists ----------
    std::vector<int> cOff((size_t)G + 1, 0);
    for (int i = 0; i < NO; i++) {
        int k = order[i];
        for (int e = pOff[k]; e < pOff[k + 1]; e++) cOff[pList[e] + 1]++;
    }
    for (int k = 0; k < G; k++) cOff[k + 1] += cOff[k];
    std::vector<int> cPos((size_t)std::max(cOff[G], 1));
    {
        std::vector<int> fill(cOff.begin(), cOff.end() - 1);
        for (int i = 0; i < NO; i++) {
            int k = order[i];
            for (int e = pOff[k]; e < pOff[k + 1]; e++) cPos[fill[pList[e]]++] = i;
        }
    }

    // ---------- slot allocation ----------
    std::vector<int> gslot((size_t)std::max(G, 1), -1);
    std::vector<int> usesLeft((size_t)std::max(G, 1), 0);
    std::vector<int> rem((size_t)std::max(G, 1), 0);
    for (int k = 0; k < G; k++) {
        rem[k] = cOff[k + 1] - cOff[k];
        usesLeft[k] = rem[k] + (endpoint[k] ? 1 : 0);
    }
    int NS = 0;
    {
        std::vector<int> freeStack;
        freeStack.reserve((size_t)G);
        for (int i = 0; i < NO; i++) {
            int k = order[i];
            int ds;
            if (!freeStack.empty()) { ds = freeStack.back(); freeStack.pop_back(); }
            else ds = NS++;
            gslot[k] = ds;
            for (int e = pOff[k]; e < pOff[k + 1]; e++) {
                int p = pList[e];
                if (--rem[p] == 0 && !endpoint[p]) freeStack.push_back(gslot[p]);
            }
        }
    }

    // ---------- code generation ----------
    size_t codeCap = (size_t)NO * 64 + 32768;
    Emitter em(codeCap);
    if (!em.ok) return result;
    const int ONES = 15;
    const int NREG = 14;
    {
        em.b(0x48); em.b(0x81); em.b(0xEC); em.d32(352);   // sub rsp, 352
        for (int r = 6; r < 16; r++) eStoreStack(em, r, (r - 6) * 32);
        eSetOnes(em, ONES);

        int regHold[16];
        for (int r = 0; r < 16; r++) regHold[r] = -1;
        uint8_t dirty[16];
        memset(dirty, 0, sizeof dirty);
        std::vector<int> gateHold((size_t)std::max(G, 1), -1);
        std::vector<int> cPtr((size_t)std::max(G, 1), 0);
        for (int k = 0; k < G; k++) cPtr[k] = cOff[k];

        struct OpD { int reg; int base; int32_t disp; };

        for (int i = 0; i < NO; i++) {
            int k = order[i];
            int t = c.type[k];
            int sg[3]; int nops = 1;
            sg[0] = c.in0[k];
            if (t != 6) sg[nops++] = c.in1[k];
            if (t == 7) sg[nops++] = c.in2[k];
            int pg[3];
            for (int q = 0; q < nops; q++) pg[q] = (sg[q] >= baseG) ? (sg[q] - baseG) : -1;

            // ---- destination register ----
            int dreg = -1;
            if (t == 7) {
                // only 'b' may be clobbered; and only if distinct from s and a registers
                int rb = (pg[2] >= 0) ? gateHold[pg[2]] : -1;
                if (rb >= 0 && usesLeft[pg[2]] == 1) {
                    int rs = (pg[0] >= 0) ? gateHold[pg[0]] : -1;
                    int ra = (pg[1] >= 0) ? gateHold[pg[1]] : -1;
                    if (rb != rs && rb != ra) dreg = rb;
                }
            } else {
                for (int q = 0; q < nops; q++) {
                    int g = pg[q];
                    if (g < 0) continue;
                    int r = gateHold[g];
                    if (r >= 0 && usesLeft[g] == 1) { dreg = r; break; }
                }
            }
            if (dreg < 0) {
                for (int r = 0; r < NREG; r++) if (regHold[r] < 0) { dreg = r; break; }
            }
            if (dreg < 0) {
                bool isOp[16];
                for (int r = 0; r < 16; r++) isOp[r] = false;
                for (int q = 0; q < nops; q++) {
                    int g = pg[q];
                    if (g >= 0 && gateHold[g] >= 0) isOp[gateHold[g]] = true;
                }
                int bestr = -1, bestnu = -1;
                for (int r = 0; r < NREG; r++) {
                    int g = regHold[r];
                    if (g < 0 || isOp[r]) continue;
                    int nu = (cPtr[g] < cOff[g + 1]) ? cPos[cPtr[g]] : (1 << 30);
                    if (nu > bestnu) { bestnu = nu; bestr = r; }
                }
                if (bestr < 0) {
                    for (int r = 0; r < NREG; r++) if (regHold[r] >= 0) { bestr = r; break; }
                }
                if (bestr < 0) bestr = 0;
                int g = regHold[bestr];
                if (g >= 0 && dirty[bestr] && usesLeft[g] > 0)
                    eStoreMem(em, bestr, 0, (int32_t)(2 + I + gslot[g]) * 32);
                if (g >= 0) gateHold[g] = -1;
                regHold[bestr] = -1; dirty[bestr] = 0;
                dreg = bestr;
            }

            // ---- operand descriptors ----
            OpD op[3];
            for (int q = 0; q < nops; q++) {
                int s = sg[q];
                if (pg[q] >= 0) {
                    int r = gateHold[pg[q]];
                    if (r >= 0) { op[q].reg = r; op[q].base = 0; op[q].disp = 0; }
                    else { op[q].reg = -1; op[q].base = 0; op[q].disp = (int32_t)(2 + I + gslot[pg[q]]) * 32; }
                } else if (s >= baseFF) {
                    op[q].reg = -1; op[q].base = 1; op[q].disp = (int32_t)(s - baseFF) * 32;
                } else {
                    op[q].reg = -1; op[q].base = 0; op[q].disp = (int32_t)s * 32;
                }
            }
            int self = dreg;
            OpD selfOp; selfOp.reg = self; selfOp.base = 0; selfOp.disp = 0;
            auto alu3 = [&](int aop, int dst, const OpD& s1, const OpD& s2) {
                if (s1.reg >= 0) {
                    if (s2.reg >= 0) eAluReg(em, aop, dst, s1.reg, s2.reg);
                    else eAluMem(em, aop, dst, s1.reg, s2.base, s2.disp);
                } else if (s2.reg >= 0) {
                    eAluMem(em, aop, dst, s2.reg, s1.base, s1.disp);
                } else {
                    eLoadMem(em, dst, s1.base, s1.disp);
                    eAluMem(em, aop, dst, dst, s2.base, s2.disp);
                }
            };
            if (t <= 2) {
                alu3(t, dreg, op[0], op[1]);
            } else if (t <= 5) {
                int aop = (t == 3) ? 0 : (t == 4 ? 1 : 2);
                alu3(aop, dreg, op[0], op[1]);
                eAluReg(em, 2, dreg, dreg, ONES);
            } else if (t == 6) {
                OpD onc; onc.reg = ONES; onc.base = 0; onc.disp = 0;
                alu3(2, dreg, op[0], onc);
            } else {
                // mux: r = a ^ (s & (a ^ b)), op[0]=s op[1]=a op[2]=b
                const int TMP = 14;
                if (op[1].reg >= 0 || dreg == op[2].reg) {
                    alu3(2, dreg, op[1], op[2]);        // dreg = a ^ b
                    alu3(0, dreg, op[0], selfOp);       // dreg = s & (a^b)
                    alu3(2, dreg, selfOp, op[1]);       // dreg = a ^ ...
                } else if (op[0].reg >= 0) {
                    alu3(0, dreg, op[2], op[0]);                     // dreg = b & s
                    eAndnMem(em, TMP, op[0].reg, op[1].base, op[1].disp);  // TMP = ~s & a
                    eAluReg(em, 1, dreg, dreg, TMP);                 // dreg |= TMP
                } else {
                    eLoadMem(em, dreg, op[0].base, op[0].disp);      // dreg = s
                    eAndnMem(em, TMP, dreg, op[1].base, op[1].disp);  // TMP = ~s & a
                    alu3(0, dreg, op[2], selfOp);                    // dreg = b & s
                    eAluReg(em, 1, dreg, dreg, TMP);                 // dreg |= TMP
                }
            }
            regHold[dreg] = k; dirty[dreg] = 1; gateHold[k] = dreg;

            // ---- release dead producers ----
            for (int e = pOff[k]; e < pOff[k + 1]; e++) {
                int p = pList[e];
                cPtr[p]++;
                if (--usesLeft[p] == 0) {
                    int r = gateHold[p];
                    if (r >= 0) {
                        if (r != dreg) { regHold[r] = -1; dirty[r] = 0; }
                        gateHold[p] = -1;
                    }
                }
            }
            if (usesLeft[k] == 0) {  // no consumers, not an endpoint: value dead
                regHold[dreg] = -1; dirty[dreg] = 0; gateHold[k] = -1;
            }
        }
        for (int r = 0; r < NREG; r++) {
            if (dirty[r] && regHold[r] >= 0)
                eStoreMem(em, r, 0, (int32_t)(2 + I + gslot[regHold[r]]) * 32);
        }
        for (int r = 6; r < 16; r++) eLoadStack(em, r, (r - 6) * 32);
        em.b(0x48); em.b(0x81); em.b(0xC4); em.d32(352);   // add rsp, 352
        em.b(0xC5); em.b(0xF8); em.b(0x77);                // vzeroupper
        em.b(0xC3);                                        // ret
    }
    typedef void (*Fn)(void*, void*);
    Fn fn = (Fn)em.base;

    // ---------- descriptor tables ----------
    struct Src { int kind; int idx; };   // 0=state slot, 1=ff
    std::vector<Src> osrc((size_t)std::max(O, 1)), dsrc((size_t)std::max(F, 1));
    for (int j = 0; j < O; j++) {
        int s = c.out[j];
        if (s >= baseG) { osrc[j].kind = 0; osrc[j].idx = 2 + I + gslot[s - baseG]; }
        else if (s >= baseFF) { osrc[j].kind = 1; osrc[j].idx = s - baseFF; }
        else { osrc[j].kind = 0; osrc[j].idx = s; }
    }
    for (int f = 0; f < F; f++) {
        int s = c.d[f];
        if (s >= baseG) { dsrc[f].kind = 0; dsrc[f].idx = 2 + I + gslot[s - baseG]; }
        else if (s >= baseFF) { dsrc[f].kind = 1; dsrc[f].idx = s - baseFF; }
        else { dsrc[f].kind = 0; dsrc[f].idx = s; }
    }

    const int nchunks = (M + 255) / 256;
    int nt = omp_get_max_threads();
    if (nt > 8) nt = 8;
    if (nt > nchunks) nt = nchunks;
    if (nt < 1) nt = 1;
    const uint64_t seed = c.seed;
    const size_t stateWords = (size_t)(2 + I + NS) * 4;
    const size_t ffBytes = (size_t)std::max(F, 1) * 32;

#pragma omp parallel num_threads(nt)
    {
        int tid = omp_get_thread_num();
        int nth = omp_get_num_threads();
        int c0 = (int)((long long)nchunks * tid / nth);
        int c1 = (int)((long long)nchunks * (tid + 1) / nth);
        uint64_t* state = (uint64_t*)alignedAlloc(stateWords * 8 + 64);
        uint8_t* ffA = (uint8_t*)alignedAlloc(ffBytes + 64);
        uint8_t* ffB = (uint8_t*)alignedAlloc(ffBytes + 64);
        uint64_t* rng = (uint64_t*)alignedAlloc(256 * 8);
        uint64_t* rstate = (uint64_t*)alignedAlloc(256 * 8);
        uint64_t* maskm = (uint64_t*)alignedAlloc(256 * 8);
        uint64_t* tbl = (uint64_t*)alignedAlloc(8 * 256 * 8);
        if (state && ffA && ffB && rng && rstate && maskm && tbl) {
            for (int chunk = c0; chunk < c1; chunk++) {
                int m0 = chunk * 256;
                int nvalid = std::min(256, M - m0);
                memset(state, 0, stateWords * 8);
                for (int w = 0; w < 4; w++) state[4 + w] = ~0ULL;
                memset(ffA, 0, ffBytes);
                uint8_t* cur = ffA;
                uint8_t* nxt = ffB;
                for (int j = 0; j < 256; j++) rstate[j] = mix64(seed ^ (uint64_t)(m0 + j));
                uint64_t HH[256];
                for (int j = 0; j < 256; j++) HH[j] = 0;
                for (int t = 0; t < T; t++) {
                    for (int j = 0; j < 256; j++) rng[j] = splitmix64_next(&rstate[j]);
                    for (int g = 0; g < 4; g++) {
                        uint64_t tmp[64];
                        for (int j = 0; j < 64; j++) tmp[j] = rng[g * 64 + j];
                        transpose64(tmp);
                        int ii = I < 64 ? I : 64;
                        for (int i = 0; i < ii; i++) state[(size_t)(2 + i) * 4 + g] = tmp[i];
                    }
                    fn(state, cur);
                    for (int f = 0; f < F; f++) {
                        uint8_t* dstp = nxt + (size_t)f * 32;
                        const uint8_t* sp = (dsrc[f].kind == 1)
                            ? (cur + (size_t)dsrc[f].idx * 32)
                            : ((const uint8_t*)state + (size_t)dsrc[f].idx * 32);
                        _mm256_store_si256((__m256i*)dstp, _mm256_load_si256((const __m256i*)sp));
                    }
                    if (O > 64) {
                        for (int j = 0; j < O; j++) {
                            uint64_t Cj = mix64((uint64_t)t * O + j);
                            const uint64_t* sp = (osrc[j].kind == 1)
                                ? ((const uint64_t*)cur + (size_t)osrc[j].idx * 4)
                                : (state + (size_t)osrc[j].idx * 4);
                            for (int w = 0; w < 4; w++) {
                                uint64_t v = sp[w];
                                while (v) { int b = __builtin_ctzll(v); v &= v - 1; HH[w * 64 + b] ^= Cj; }
                            }
                        }
                    } else {
                        uint64_t C[64];
                        for (int j = 0; j < O; j++) C[j] = mix64((uint64_t)t * O + j);
                        for (int j = O; j < 64; j++) C[j] = 0;
                        for (int e = 0; e < 8; e++) {
                            tbl[e * 256] = 0;
                            for (int v = 1; v < 256; v++)
                                tbl[e * 256 + v] = tbl[e * 256 + (v & (v - 1))] ^ C[e * 8 + __builtin_ctz(v)];
                        }
                        for (int g = 0; g < 4; g++) {
                            uint64_t tmp[64];
                            for (int j = 0; j < O; j++) {
                                const uint64_t* sp = (osrc[j].kind == 1)
                                    ? ((const uint64_t*)cur + (size_t)osrc[j].idx * 4)
                                    : (state + (size_t)osrc[j].idx * 4);
                                tmp[j] = sp[g];
                            }
                            for (int j = O; j < 64; j++) tmp[j] = 0;
                            transpose64(tmp);
                            for (int m = 0; m < 64; m++) maskm[g * 64 + m] = tmp[m];
                        }
                        for (int m = 0; m < nvalid; m++) {
                            uint64_t mk = maskm[m];
                            HH[m] ^= tbl[mk & 255] ^ tbl[256 + ((mk >> 8) & 255)] ^
                                     tbl[512 + ((mk >> 16) & 255)] ^ tbl[768 + ((mk >> 24) & 255)] ^
                                     tbl[1024 + ((mk >> 32) & 255)] ^ tbl[1280 + ((mk >> 40) & 255)] ^
                                     tbl[1536 + ((mk >> 48) & 255)] ^ tbl[1792 + ((mk >> 56) & 255)];
                        }
                    }
                    uint8_t* sw = cur; cur = nxt; nxt = sw;
                }
                for (int m = 0; m < nvalid; m++) result[m0 + m] = HH[m];
            }
        }
        if (state) alignedFree(state);
        if (ffA) alignedFree(ffA);
        if (ffB) alignedFree(ffB);
        if (rng) alignedFree(rng);
        if (rstate) alignedFree(rstate);
        if (maskm) alignedFree(maskm);
        if (tbl) alignedFree(tbl);
    }
    return result;
}


