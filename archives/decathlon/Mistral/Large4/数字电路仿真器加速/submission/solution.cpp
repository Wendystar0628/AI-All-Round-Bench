// 数字电路仿真器加速
// 思路：按激励(m)做位并行，每线程处理 256 个激励（1 个 AVX2 向量/信号）。
// 门按 DFS 后序拓扑序评估；最近 W 个门的值放在 L2 驻留的环形缓冲里，
// 长寿命门（消费者距离 >= W）额外存入紧凑大数组（L3 驻留）。
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <immintrin.h>
#include <omp.h>
#ifndef _WIN32
#include <sys/mman.h>
#endif
#ifdef _WIN32
#include <malloc.h>
#include <windows.h>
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

// vpternlog imm for 2-input funcs with operands (a,b,a): idx = a*4+b*2+a
// AND 0x80, OR 0xA4, XOR 0x24, NAND 0x25, NOR 0x01, XNOR 0x81
// NOT(a) with (a,a,a): imm 0x01 ; MUX(s,x,y) with (s,x,y): imm 0xAC

#ifndef RING_W
#define RING_W 4096
#endif

std::vector<uint64_t> simulate(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    const uint64_t seed = c.seed;
    const int GS = 2 + I + F;           // first gate signal id
    const int W = RING_W;               // ring size (power of two)
    const uint32_t NONE = 0xFFFFFFFFu;

    // ---------- topo order (iterative DFS post-order) ----------
    std::vector<int> order;
    order.reserve(G);
    std::vector<uint8_t> vis(G, 0);
    {
        std::vector<int> st;
        st.reserve(1 << 16);
        for (int g0 = 0; g0 < G; g0++) {
            if (vis[g0]) continue;
            st.push_back(g0);
            while (!st.empty()) {
                int x = st.back(); st.pop_back();
                if (x < 0) { order.push_back(~x); continue; }
                int u = x;
                if (vis[u]) continue;
                vis[u] = 1;
                st.push_back(~u);
                for (int k = 0; k < 3; k++) {
                    int y = (k == 0 ? c.in0[u] : (k == 1 ? c.in1[u] : c.in2[u]));
                    if (y >= GS) {
                        int v = y - GS;
                        if (!vis[v]) st.push_back(v);
                    }
                }
            }
        }
    }
    // order.size() == G guaranteed (DAG)
    std::vector<int> pos(G);
    for (int p = 0; p < G; p++) pos[order[p]] = p;

    // ---------- maxfwd, long-lived, llid ----------
    std::vector<int> maxfwd(G, 0);
    for (int p = 0; p < G; p++) {
        int u = order[p];
        int y0 = c.in0[u], y1 = c.in1[u], y2 = c.in2[u];
        if (y0 >= GS) { int q = pos[y0 - GS]; int dd = p - q; if (dd > maxfwd[y0 - GS]) maxfwd[y0 - GS] = dd; }
        if (y1 >= GS) { int q = pos[y1 - GS]; int dd = p - q; if (dd > maxfwd[y1 - GS]) maxfwd[y1 - GS] = dd; }
        if (y2 >= GS) { int q = pos[y2 - GS]; int dd = p - q; if (dd > maxfwd[y2 - GS]) maxfwd[y2 - GS] = dd; }
    }
    for (int j = 0; j < O; j++) if (c.out[j] >= GS) maxfwd[c.out[j] - GS] = 0x7FFFFFFF;
    for (int f = 0; f < F; f++) if (c.d[f] >= GS) maxfwd[c.d[f] - GS] = 0x7FFFFFFF;
    int n_ll = 0;
    std::vector<int> llid(G, -1);
    for (int p = 0; p < G; p++) {
        int g = order[p];
        if (maxfwd[g] >= W) llid[g] = n_ll++;
    }

    // ---------- layout ----------
    // slot(signal) = signal for signal < 2+I+F (const/PI/ff_cur); ff_next: 2+I+F+f;
    // ring slot s: 2+I+2F+s ; big llid: 2+I+2F+W+llid
    const int FFN = 2 + I + F;          // start of ff_next (ff_cur = slots [2+I, 2+I+F))
    const int RING = 2 + I + 2 * F;     // start of ring
    const int BIG = 2 + I + 2 * F + W;  // start of big
    const int NS = 2 + I + 2 * F + W + n_ll;
    const int STRIDE = 32;              // bytes per slot (pw=4 words)

    auto slot_off = [&](int slot) -> uint32_t { return (uint32_t)slot * STRIDE; };
    auto sig_off = [&](int x, int p) -> uint32_t {
        if (x < GS) return slot_off(x);
        int q = pos[x - GS];
        int dist = p - q;
        if (dist < W) return slot_off(RING + (q & (W - 1)));
        return slot_off(BIG + llid[x - GS]);
    };

    // ---------- per-gate meta in topo order ----------
    std::vector<uint8_t> gtype(G);
    std::vector<uint32_t> go0(G), go1(G), go2(G), gring(G), gbig(G);
    for (int p = 0; p < G; p++) {
        int u = order[p];
        gtype[p] = c.type[u];
        go0[p] = sig_off(c.in0[u], p);
        go1[p] = (c.type[u] == 6) ? 0 : sig_off(c.in1[u], p);
        go2[p] = (c.type[u] == 7) ? sig_off(c.in2[u], p) : 0;
        gring[p] = slot_off(RING + (p & (W - 1)));
        gbig[p] = (llid[u] >= 0) ? slot_off(BIG + llid[u]) : NONE;
    }
    std::vector<uint32_t> outoff(O), doff(F);
    for (int j = 0; j < O; j++) outoff[j] = sig_off(c.out[j], G); // p=G: all gate dists >= ... force? dist=G-q could be <W for late gates!
    for (int f = 0; f < F; f++) doff[f] = sig_off(c.d[f], G);
    // NOTE: for out/d the gate must be long-lived (forced above), so sig_off returns BIG offset. But if dist<W it would return ring -- for p=G, dist = G-q >= W unless q > G-W. Forced long-lived means llid set, but sig_off checks dist<W first! Fix: for out/d use big directly.
    for (int j = 0; j < O; j++) if (c.out[j] >= GS) outoff[j] = slot_off(BIG + llid[c.out[j] - GS]);
    for (int f = 0; f < F; f++) if (c.d[f] >= GS) doff[f] = slot_off(BIG + llid[c.d[f] - GS]);

    // ---------- digest table ----------
    std::vector<uint64_t> mixTab((size_t)T * O);
    for (int t = 0; t < T; t++)
        for (int j = 0; j < O; j++) {
            uint64_t k = (uint64_t)t * O + j;
            mixTab[(size_t)t * O + j] = mix64(k);
        }

    // ---------- JIT: emit one straight-line AVX2 function for a cycle ----------
    // fn(char* mem): rcx = mem (Win64). Uses ymm0..ymm5 only.
    // reg cache: regval[r] = topo pos of gate whose value is in ymm r, or -1.
    using CycleFn = void (*)(char*);
    CycleFn cycleFn = nullptr;
    std::vector<uint8_t> jcode;
    void* jmem = nullptr;
    if (G > 0) {
        jcode.reserve((size_t)G * 40 + 64);
        auto emit8 = [&](uint8_t b) { jcode.push_back(b); };
        auto emit32 = [&](uint32_t v) { jcode.push_back(v & 255); jcode.push_back((v >> 8) & 255); jcode.push_back((v >> 16) & 255); jcode.push_back((v >> 24) & 255); };
        // load ymm_dst, [rcx+disp32]
        auto jload = [&](int dst, uint32_t disp) {
            emit8(0xC5); emit8(0xFE); emit8(0x6F); emit8((uint8_t)(0x80 | (dst << 3) | 0x01)); emit32(disp);
        };
        // store [rcx+disp32], ymm_src
        auto jstore = [&](int src, uint32_t disp) {
            emit8(0xC5); emit8(0xFE); emit8(0x7F); emit8((uint8_t)(0x80 | (src << 3) | 0x01)); emit32(disp);
        };
        // alu op(dst, a, b): vpand DB / vpor EB / vpxor EF / vpandn DF
        auto jalu = [&](uint8_t op, int d, int s1, int s2) {
            // Intel: op d, s1, s2  ->  reg=d, vvvv=~s1, rm=s2
            emit8(0xC5); emit8((uint8_t)(0x85 | ((~s1 & 0xF) << 3))); emit8(op);
            emit8((uint8_t)(0xC0 | (d << 3) | s2));
        };
        // alu with memory operand: op(dst, a, [rcx+disp])
        auto jalum = [&](uint8_t op, int d, int s1, uint32_t disp) {
            // Intel: op d, s1, [rcx+disp] -> reg=d, vvvv=~s1, rm=mem
            emit8(0xC5); emit8((uint8_t)(0x85 | ((~s1 & 0xF) << 3))); emit8(op);
            emit8((uint8_t)(0x80 | (d << 3) | 0x01)); emit32(disp);
        };
        const int NR = 6;
        int regval[NR];
        for (int r = 0; r < NR; r++) regval[r] = -1;
        long long tick[NR];
        for (int r = 0; r < NR; r++) tick[r] = 0;
        long long clock_ = 0;
        auto allocReg = [&](uint32_t excl) -> int {
            for (int r = 0; r < NR; r++)
                if (!(excl & (1u << r)) && regval[r] == -1) return r;
            int best = -1; long long bt = 1LL << 62;
            for (int r = 0; r < NR; r++) {
                if (excl & (1u << r)) continue;
                if (tick[r] < bt) { bt = tick[r]; best = r; }
            }
            regval[best] = -1;
            return best;
        };
        for (int p = 0; p < G; p++) {
            int u = order[p];
            uint8_t ty = c.type[u];
            int sigs[3] = {c.in0[u], c.in1[u], c.in2[u]};
            int nops = (ty == 6) ? 1 : (ty == 7) ? 3 : 2;
            int ops[3]; // >=0: reg; -1: const0; -2: const1
            uint32_t live = 0;
            for (int k = 0; k < nops; k++) {
                int x = sigs[k];
                if (x == 0) { ops[k] = -1; continue; }
                if (x == 1) { ops[k] = -2; continue; }
                if (x < GS) {
                    int r = allocReg(live);
                    jload(r, slot_off(x));
                    tick[r] = ++clock_; live |= 1u << r;
                    ops[k] = r;
                } else {
                    int q = pos[x - GS];
                    int f = -1;
                    for (int r = 0; r < NR; r++) if (regval[r] == q) { f = r; break; }
                    if (false) { ops[k] = f; live |= 1u << f; }
                    else {
                        int r = allocReg(live);
                        jload(r, sig_off(x, p));
                        regval[r] = q; tick[r] = ++clock_; live |= 1u << r;
                        ops[k] = r;
                    }
                }
            }
            // dest: reuse reg of a gate input that has no future consumers
            int d = -1;
            for (int k = 0; k < nops; k++) {
                if (ops[k] >= 0) {
                    int q = regval[ops[k]];
                    if (false) { d = ops[k]; break; }
                }
            }
            if (d < 0) d = allocReg(live);
            live |= 1u << d;
            // materialize const operands into regs
            for (int k = 0; k < nops; k++) {
                if (ops[k] == -1) { int r = allocReg(live); jload(r, 0); tick[r] = ++clock_; live |= 1u << r; ops[k] = r; }
                else if (ops[k] == -2) { int r = allocReg(live); jload(r, 32); tick[r] = ++clock_; live |= 1u << r; ops[k] = r; }
            }
            int a0 = ops[0], a1 = nops > 1 ? ops[1] : -1, a2 = nops > 2 ? ops[2] : -1;
            switch (ty) {
                case 0: jalu(0xDB, d, a0, a1); break;                                    // AND
                case 1: jalu(0xEB, d, a0, a1); break;                                    // OR
                case 2: jalu(0xEF, d, a0, a1); break;                                    // XOR
                case 3: { int t = allocReg(live); live |= 1u << t; jalu(0xDB, t, a0, a1); jalum(0xEF, d, t, 32); break; } // NAND = (a&b)^ones
                case 4: { int t = allocReg(live); live |= 1u << t; jalu(0xEB, t, a0, a1); jalum(0xEF, d, t, 32); break; } // NOR
                case 5: { int t = allocReg(live); live |= 1u << t; jalu(0xEF, t, a0, a1); jalum(0xEF, d, t, 32); break; } // XNOR
                case 6: jalum(0xEF, d, a0, 32); break;                                   // NOT = a^ones
                default: { // MUX s,a,b: (s&b)|(~s&a)
                    int t1 = allocReg(live); live |= 1u << t1; jalu(0xDB, t1, a0, a2);
                    int t2 = allocReg(live); live |= 1u << t2; jalu(0xDF, t2, a0, a1);
                    jalu(0xEB, d, t1, t2);
                    break;
                }
            }
            jstore(d, gring[p]);
            if (gbig[p] != NONE) jstore(d, gbig[p]);
            regval[d] = p; tick[d] = ++clock_;
            // free regs holding dead values
            for (int r = 0; r < NR; r++)
                if (r != d && regval[r] >= 0 && regval[r] + maxfwd[order[regval[r]]] <= p) regval[r] = -1;
        }
        // epilogue: vzeroupper; ret
        emit8(0xC5); emit8(0xF8); emit8(0x77);
        emit8(0xC3);
#ifdef _WIN32
        jmem = VirtualAlloc(nullptr, jcode.size(), MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
        if (jmem) {
            memcpy(jmem, jcode.data(), jcode.size());
            FlushInstructionCache(GetCurrentProcess(), jmem, jcode.size());
            cycleFn = (CycleFn)jmem;
        }
#else
        jmem = mmap(nullptr, jcode.size(), PROT_READ | PROT_WRITE | PROT_EXEC, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        if (jmem != MAP_FAILED) { memcpy(jmem, jcode.data(), jcode.size()); cycleFn = (CycleFn)jmem; }
#endif
    }

    // ---------- parallel simulation ----------
    std::vector<uint64_t> H(M, 0);
    const int nblk = (M + 255) / 256;
    int nt = omp_get_max_threads();
    if (nt > 16) nt = 16;
    if (nt > nblk) nt = nblk;
    if (nt < 1) nt = 1;

#pragma omp parallel num_threads(nt)
    {
        int tid = omp_get_thread_num();
        size_t membytes = (size_t)NS * STRIDE;
#ifdef _WIN32
        __m256i* mem = (__m256i*)_aligned_malloc(membytes, 64);
#else
        __m256i* mem = (__m256i*)aligned_alloc(64, (membytes + 63) & ~63ull);
#endif
        char* base = (char*)mem;
        // per-thread scratch
        std::vector<uint64_t> state(256);
        std::vector<uint64_t> piw((size_t)I * 4);
        uint64_t hacc[256];
        if (mem != nullptr)
        {
#pragma omp for schedule(static)
        for (int blk = 0; blk < nblk; blk++) {
            int m0 = blk * 256;
            // init
            memset(base, 0, membytes);
            // const1 = all ones
            for (int k = 0; k < 4; k++) _mm256_store_si256((__m256i*)(base + 32 + k * 32), _mm256_set1_epi64x(-1));
            for (int i = 0; i < 256; i++) {
                uint64_t m = (uint64_t)(m0 + i);
                state[i] = mix64(seed ^ m);
            }
            memset(hacc, 0, sizeof(hacc));
            for (int t = 0; t < T; t++) {
                // ---- PI ----
                memset(piw.data(), 0, piw.size() * 8);
                for (int i = 0; i < 256; i++) {
                    uint64_t r = splitmix64_next(&state[i]);
                    int w = i >> 6, b = i & 63;
                    for (int k = 0; k < I; k++)
                        piw[(size_t)k * 4 + w] |= ((r >> k) & 1ull) << b;
                }
                for (int k = 0; k < I; k++)
                    for (int w = 0; w < 4; w++)
                        *(uint64_t*)(base + slot_off(2 + k) + w * 8) = piw[(size_t)k * 4 + w];
                // ---- gates ----
                if (cycleFn) {
                    cycleFn(base);
                } else {
                    const uint8_t* ty = gtype.data();
                    const uint32_t* p0 = go0.data(); const uint32_t* p1 = go1.data();
                    const uint32_t* p2 = go2.data(); const uint32_t* pr = gring.data();
                    const uint32_t* pb = gbig.data();
                    uint32_t ringoff = slot_off(RING);
                    uint32_t ringend = slot_off(RING + W);
                    const __m256i ones = _mm256_set1_epi64x(-1);
                    for (int p = 0; p < G; p++) {
                        __m256i a = _mm256_load_si256((const __m256i*)(base + p0[p]));
                        __m256i r;
                        switch (ty[p]) {
                            case 0: r = _mm256_and_si256(a, _mm256_load_si256((const __m256i*)(base + p1[p]))); break;
                            case 1: r = _mm256_or_si256(a, _mm256_load_si256((const __m256i*)(base + p1[p]))); break;
                            case 2: r = _mm256_xor_si256(a, _mm256_load_si256((const __m256i*)(base + p1[p]))); break;
                            case 3: r = _mm256_xor_si256(_mm256_and_si256(a, _mm256_load_si256((const __m256i*)(base + p1[p]))), ones); break;
                            case 4: r = _mm256_xor_si256(_mm256_or_si256(a, _mm256_load_si256((const __m256i*)(base + p1[p]))), ones); break;
                            case 5: r = _mm256_xor_si256(_mm256_xor_si256(a, _mm256_load_si256((const __m256i*)(base + p1[p]))), ones); break;
                            case 6: r = _mm256_xor_si256(a, ones); break;
                            default: { // MUX: in0=s, in1=a, in2=b
                                __m256i s = a;
                                __m256i x = _mm256_load_si256((const __m256i*)(base + p1[p]));
                                __m256i y = _mm256_load_si256((const __m256i*)(base + p2[p]));
                                r = _mm256_or_si256(_mm256_and_si256(s, y), _mm256_andnot_si256(s, x));
                                break;
                            }
                        }
                        _mm256_store_si256((__m256i*)(base + ringoff), r);
                        uint32_t bo = pb[p];
                        if (bo != NONE) _mm256_store_si256((__m256i*)(base + bo), r);
                        ringoff += STRIDE;
                        if (ringoff == ringend) ringoff = slot_off(RING);
                        (void)pr;
                    }
                }
                // ---- digest ----
                for (int j = 0; j < O; j++) {
                    const char* op = base + outoff[j];
                    uint64_t val = mixTab[(size_t)t * O + j];
                    for (int w = 0; w < 4; w++) {
                        uint64_t word = *(const uint64_t*)(op + w * 8);
                        while (word) {
                            int b = __builtin_ctzll(word);
                            hacc[w * 64 + b] ^= val;
                            word &= word - 1;
                        }
                    }
                }
                // ---- FF update ----
                for (int f = 0; f < F; f++)
                    _mm256_store_si256((__m256i*)(base + slot_off(FFN + f)),
                                       _mm256_load_si256((const __m256i*)(base + doff[f])));
                memcpy(base + slot_off(2 + I), base + slot_off(FFN), (size_t)F * STRIDE);
            }
            for (int i = 0; i < 256; i++) {
                int m = m0 + i;
                if (m < M) H[m] = hacc[i];
            }
        }
        } // if (mem != nullptr)
#ifdef _WIN32
        _aligned_free(mem);
#else
        free(mem);
#endif
    }
    if (jmem) {
#ifdef _WIN32
        VirtualFree(jmem, 0, MEM_RELEASE);
#else
        munmap(jmem, jcode.size());
#endif
    }
    return H;
}
