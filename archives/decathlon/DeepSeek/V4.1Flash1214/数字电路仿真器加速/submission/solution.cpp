#include <cstdint>
#include <vector>
#include <algorithm>
#include <cstring>
#include <cstdlib>
#include <immintrin.h>
#include <omp.h>
#pragma GCC optimize("O3,unroll-loops")
#ifdef _WIN32
#include <windows.h>
#endif
#ifdef DBG2
#include <cstdio>
#include <chrono>
#endif
#ifdef DBGT
#include <cstdio>
#include <chrono>
#endif

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

static inline uint64_t sm_next(uint64_t& s) {
    uint64_t z = (s += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}
static inline uint64_t mix64(uint64_t x) {
    x += 0x9E3779B97F4A7C15ULL;
    x = (x ^ (x >> 30)) * 0xBF58476D1CE4E5B9ULL;
    x = (x ^ (x >> 27)) * 0x94D049BB133111EBULL;
    return x ^ (x >> 31);
}
static uint64_t g_spread[256];
static inline void transpose64(uint64_t* a) {
    uint64_t out[64];
    memset(out, 0, sizeof out);
    for (int rb = 0; rb < 8; ++rb) {
        for (int cb = 0; cb < 8; ++cb) {
            uint64_t x = 0;
            for (int r = 0; r < 8; ++r) {
                uint8_t byte = (uint8_t)(a[rb * 8 + r] >> (cb * 8));
                x |= g_spread[byte] << r;
            }
            uint64_t sh = (uint64_t)rb * 8;
            for (int cc = 0; cc < 8; ++cc)
                out[cb * 8 + cc] |= ((x >> (cc * 8)) & 0xFFULL) << sh;
        }
    }
    memcpy(a, out, sizeof out);
}

// Normalized gate types:
// 0 AND, 1 OR, 2 XOR, 3 ANDNOT (~a & b), 4 MUX (b0 normal, b1 normal), 5 MUX (b1 complemented)
struct COp {
    int8_t reg;      // >=0 ring register, -1 => memory at disp (byte)
    uint32_t disp;
};
struct CInst {
    COp a, b, c;
    uint32_t odisp;
    int8_t oreg;
    uint8_t type;
};

static inline void emit_vex(uint8_t*& p, int dst, int vreg, int pp, bool rmReg, int rm) {
    int R = (~(dst >> 3)) & 1;
    if (!rmReg || rm < 8) {
        *p++ = 0xC5;
        *p++ = (uint8_t)((R << 7) | (((~vreg) & 0xF) << 3) | 4 | pp);
    } else {
        *p++ = 0xC4;
        int X = 1;
        int B = rmReg ? ((~(rm >> 3)) & 1) : 1;
        *p++ = (uint8_t)((R << 7) | (X << 6) | (B << 5) | 1);
        *p++ = (uint8_t)((((~vreg) & 0xF) << 3) | 4 | pp);
    }
}
static inline void emit_load(uint8_t*& p, int dst, uint32_t disp) {
    emit_vex(p, dst, 0, 2, false, 1);
    *p++ = 0x6F;
    *p++ = (uint8_t)(0x80 | ((dst & 7) << 3) | 1);
    memcpy(p, &disp, 4); p += 4;
}
static inline void emit_store(uint8_t*& p, int src, uint32_t disp) {
    emit_vex(p, src, 0, 2, false, 1);
    *p++ = 0x7F;
    *p++ = (uint8_t)(0x80 | ((src & 7) << 3) | 1);
    memcpy(p, &disp, 4); p += 4;
}
static inline void emit_op_mem(uint8_t*& p, uint8_t opcode, int dst, int vreg, uint32_t disp) {
    emit_vex(p, dst, vreg, 1, false, 1);
    *p++ = opcode;
    *p++ = (uint8_t)(0x80 | ((dst & 7) << 3) | 1);
    memcpy(p, &disp, 4); p += 4;
}
static inline void emit_op_reg(uint8_t*& p, uint8_t opcode, int dst, int vreg, int rm) {
    emit_vex(p, dst, vreg, 1, true, rm);
    *p++ = opcode;
    *p++ = (uint8_t)(0xC0 | ((dst & 7) << 3) | (rm & 7));
}

static void* buildJit2(const CInst* ins, int G, uint32_t saveDisp) {
    size_t cap = (size_t)G * 36 + 1600;
    uint8_t* code = (uint8_t*)VirtualAlloc(nullptr, cap, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
    if (!code) return nullptr;
    uint8_t* p = code;
    // Save nonvolatile ymm6..15 into scratch area at end of values buffer.
    for (int r = 6; r < 16; ++r) emit_store(p, r, saveDisp + (uint32_t)((r - 6) * 32));
    auto opcode2 = [](int t) -> uint8_t {
        if (t == 0) return 0xDB; // AND/Sel
        if (t == 1) return 0xEB; // OR
        if (t == 2) return 0xEF; // XOR
        return 0xDF;             // ANDNOT
    };
    for (int i = 0; i < G; ++i) {
        const CInst& g = ins[i];
        int dst = g.oreg;
        if (g.type <= 2) {
            uint8_t oc = opcode2(g.type);
            if (g.a.reg >= 0 && g.b.reg >= 0) {
                if (g.a.reg < 8 && g.b.reg >= 8) emit_op_reg(p, oc, dst, g.b.reg, g.a.reg);
                else emit_op_reg(p, oc, dst, g.a.reg, g.b.reg);
            }
            else if (g.a.reg >= 0) emit_op_mem(p, oc, dst, g.a.reg, g.b.disp);
            else if (g.b.reg >= 0) emit_op_mem(p, oc, dst, g.b.reg, g.a.disp);
            else { emit_load(p, dst, g.a.disp); emit_op_mem(p, oc, dst, dst, g.b.disp); }
        } else if (g.type == 3) {
            if (g.a.reg >= 0) {
                if (g.b.reg >= 0) emit_op_reg(p, 0xDF, dst, g.a.reg, g.b.reg);
                else emit_op_mem(p, 0xDF, dst, g.a.reg, g.b.disp);
            } else {
                if (g.b.reg >= 0) {
                    emit_load(p, dst, g.a.disp);
                    emit_op_reg(p, 0xDF, dst, dst, g.b.reg);
                } else {
                    emit_load(p, dst, g.a.disp);
                    emit_op_mem(p, 0xDF, dst, dst, g.b.disp);
                }
            }
        } else {
            int sreg;
            if (g.a.reg >= 0) sreg = g.a.reg;
            else { emit_load(p, dst, g.a.disp); sreg = dst; }
            if (g.b.reg >= 0) emit_op_reg(p, 0xDF, 14, sreg, g.b.reg);
            else emit_op_mem(p, 0xDF, 14, sreg, g.b.disp);
            if (g.type == 4) {
                if (g.c.reg >= 0) emit_op_reg(p, 0xDB, 15, sreg, g.c.reg);
                else emit_op_mem(p, 0xDB, 15, sreg, g.c.disp);
            } else {
                if (g.c.reg >= 0) emit_op_reg(p, 0xDF, 15, g.c.reg, sreg);
                else {
                    emit_op_mem(p, 0xDB, 15, sreg, g.c.disp);
                    emit_op_reg(p, 0xEF, 15, sreg, 15);
                }
            }
            emit_op_reg(p, 0xEB, g.oreg, 14, 15);
        }
        if (g.odisp != 0) {
#ifdef DBG2
            fprintf(stderr, "store i=%d dst=%d disp=%u\n", i, dst, g.odisp);
#endif
            emit_store(p, dst, g.odisp);
        }
    }
    for (int r = 6; r < 16; ++r) emit_load(p, r, saveDisp + (uint32_t)((r - 6) * 32));
    *p++ = 0xC3;
    FlushInstructionCache(GetCurrentProcess(), code, (SIZE_T)(p - code));
#ifdef DBG2
    fprintf(stderr, "code_len=%d\n", (int)(p-code));
    for (int z = 0; z < (int)(p-code) && z < 200; ++z) fprintf(stderr, "%02x", code[z]);
    fprintf(stderr, "\n");
#endif
    return code;
}

static const int NRING = 14;
static const int RSHORT = NRING - 1;

static void evalChunk2(const Circuit& c, int chunk, const CInst* __restrict inst, int Gact,
                       int base, int maxslots, const uint32_t* __restrict dstOff,
                       const uint8_t* __restrict dstInv, const uint32_t* __restrict outOff,
                       const uint8_t* __restrict outInv, const uint64_t* __restrict mixc,
                       uint64_t* __restrict result, void (*jitfn)(uint64_t*)) {
    const int I = c.I, F = c.F, O = c.O, M = c.M, T = c.T;
    const int W = 4;
    size_t vwords = (size_t)maxslots * W + 40;
    uint64_t* vals = (uint64_t*)_mm_malloc(((vwords * 8 + 31) & ~31ULL), 32);
    uint64_t* nextff = (uint64_t*)_mm_malloc((size_t)F * W * 8, 32);
    size_t ibsz = (size_t)T * I * W;
    uint64_t* ibuf = (uint64_t*)_mm_malloc(((ibsz * 8 + 31) & ~31ULL), 32);
    if (!vals || !nextff || !ibuf) {
        if (vals) _mm_free(vals);
        if (nextff) _mm_free(nextff);
        if (ibuf) _mm_free(ibuf);
        return;
    }
    memset(vals, 0, vwords * 8);
    for (int w = 0; w < W; ++w) vals[1 * W + w] = ~0ULL;
    const int m0 = chunk * 256;
    uint64_t state[256];
    for (int q = 0; q < 256; ++q) state[q] = mix64(c.seed ^ (uint64_t)(m0 + q));
    for (int t = 0; t < T; ++t) {
        for (int w = 0; w < 4; ++w) {
            uint64_t a[64];
            for (int q = 0; q < 64; ++q) a[q] = sm_next(state[w * 64 + q]);
            transpose64(a);
            uint64_t* dst = ibuf + ((size_t)t * I) * W + w;
            for (int i = 0; i < I; ++i) dst[(size_t)i * W] = a[i];
        }
    }
    uint64_t H[256];
    memset(H, 0, sizeof H);
    for (int t = 0; t < T; ++t) {
        const uint64_t* inp = ibuf + (size_t)t * I * W;
        for (int i = 0; i < I; ++i) {
            __m256i x = _mm256_loadu_si256((const __m256i*)(inp + (size_t)i * W));
            _mm256_storeu_si256((__m256i*)(vals + (size_t)(2 + i) * W), x);
        }
        jitfn(vals);
        for (int j = 0; j < O; ++j) {
            uint64_t cc = mixc[(size_t)t * O + j];
            const uint64_t* op = vals + outOff[j];
            bool inv = outInv[j] != 0;
            for (int w = 0; w < W; ++w) {
                uint64_t bits = inv ? ~op[w] : op[w];
                while (bits) {
                    int b = __builtin_ctzll(bits);
                    H[w * 64 + b] ^= cc;
                    bits &= bits - 1;
                }
            }
        }
        for (int f = 0; f < F; ++f) {
            __m256i x = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f]));
            if (dstInv[f]) x = _mm256_xor_si256(x, _mm256_set1_epi64x(-1));
            _mm256_storeu_si256((__m256i*)(nextff + (size_t)f * W), x);
        }
        for (int f = 0; f < F; ++f) {
            __m256i x = _mm256_loadu_si256((const __m256i*)(nextff + (size_t)f * W));
            _mm256_storeu_si256((__m256i*)(vals + (size_t)(2 + I + f) * W), x);
        }
    }
    for (int q = 0; q < 256; ++q) {
        int m = m0 + q;
        if (m < M) result[m] = H[q];
    }
    _mm_free(vals);
    _mm_free(nextff);
    _mm_free(ibuf);
}

std::vector<uint64_t> simulate(const Circuit& c) {
#ifdef DBGT
    auto t_start = std::chrono::steady_clock::now();
#endif
#ifdef DBG2
    auto tm0 = std::chrono::steady_clock::now();
#endif
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    const int base = I + F + 2;
    for (int b = 0; b < 256; ++b) {
        uint64_t x = 0;
        for (int ch = 0; ch < 8; ++ch) if ((b >> ch) & 1) x |= 1ULL << (ch * 8);
        g_spread[b] = x;
    }
    // Build gate dependence metadata.
    std::vector<int> outdeg(G, 0);
    for (int k = 0; k < G; ++k) {
        int t = c.type[k];
        int cnt = (t == 6 ? 1 : (t == 7 ? 3 : 2));
        int xs[3] = {c.in0[k], c.in1[k], c.in2[k]};
        for (int q = 0; q < cnt; ++q) if (xs[q] >= base) outdeg[xs[q] - base]++;
    }
    auto makeDfsOrder = [&]() {
        std::vector<int> order(G);
        std::vector<uint8_t> vis(G, 0);
        std::vector<int> stN, stI;
        stN.reserve(G); stI.reserve(G);
        int cntOrd = 0;
        auto doRoot = [&](int root) {
            vis[root] = 1; stN.push_back(root); stI.push_back(0);
            while (!stN.empty()) {
                int u = stN.back(); int idx = stI.back();
                int t = c.type[u];
                int xs[3] = {c.in0[u], c.in1[u], c.in2[u]};
                int cnt = (t == 6 ? 1 : (t == 7 ? 3 : 2));
                while (idx < cnt && xs[idx] < base) idx++;
                if (idx < cnt) {
                    stI.back() = idx + 1;
                    int v = xs[idx] - base;
                    if (!vis[v]) { vis[v] = 1; stN.push_back(v); stI.push_back(0); }
                } else {
                    order[cntOrd++] = u;
                    stN.pop_back(); stI.pop_back();
                }
            }
        };
        for (int root = 0; root < G; ++root) {
            if (outdeg[root] != 0 || vis[root]) continue;
            doRoot(root);
        }
        for (int k = 0; k < G; ++k) if (!vis[k]) order[cntOrd++] = k;
        return order;
    };
    auto order = makeDfsOrder();
#ifdef DBGT
    auto t_order = std::chrono::steady_clock::now();
#endif

    // Polarity propagation and normalization.
    std::vector<uint8_t> pol(G, 0), active(G, 0), nt(G, 0);
    std::vector<int> canon(G, -1), n0(G, 0), n1(G, 0), n2(G, 0);
    auto polSig = [&](int x) -> int {
        return (x < base) ? 0 : (int)pol[x - base];
    };
    auto canonSig = [&](int x) -> int {
        return (x < base) ? x : canon[x - base];
    };
    for (int p = 0; p < G; ++p) {
        int k = order[p];
        int t = c.type[k];
        int x0 = c.in0[k], x1 = c.in1[k], x2 = c.in2[k];
        int pa = polSig(x0);
        if (t == 6) {
            pol[k] = (uint8_t)(pa ^ 1);
            active[k] = 0;
            canon[k] = canonSig(x0);
            continue;
        }
        if (t == 7) {
            int pb = polSig(x1), pc = polSig(x2);
            if (x1 == x2) {
                pol[k] = (uint8_t)pb; active[k] = 0; canon[k] = canonSig(x1); continue;
            }
            int po = (pa == 0) ? pb : pc;
            pol[k] = (uint8_t)po;
            int d0, d1, pd0, pd1;
            if (pa == 0) { d0 = x1; d1 = x2; pd0 = pb; pd1 = pc; }
            else { d0 = x2; d1 = x1; pd0 = pc; pd1 = pb; }
            int flag = pd1 ^ po;
            nt[k] = (uint8_t)(flag ? 5 : 4);
            n0[k] = x0; n1[k] = d0; n2[k] = d1;
            active[k] = 1; canon[k] = base + k;
            continue;
        }
        int xb = x1;
        int pb = polSig(xb);
        if (x0 == xb) {
            if (t == 2) { pol[k] = 0; active[k] = 0; canon[k] = 0; continue; }
            if (t == 5) { pol[k] = 0; active[k] = 0; canon[k] = 1; continue; }
            int inv = (t == 3 || t == 4) ? 1 : 0;
            pol[k] = (uint8_t)(pa ^ inv);
            active[k] = 0; canon[k] = canonSig(x0);
            continue;
        }
        active[k] = 1; canon[k] = base + k;
        int inv = (t == 3 || t == 4 || t == 5) ? 1 : 0;
        int po, otp, oa, ob;
        if (t == 0 || t == 3) { // AND family
            if (pa == 0 && pb == 0) { po = inv; otp = 0; oa = x0; ob = xb; }
            else if (pa == 1 && pb == 1) { po = inv ^ 1; otp = 1; oa = x0; ob = xb; }
            else if (pa == 1 && pb == 0) { po = inv; otp = 3; oa = x0; ob = xb; }
            else { po = inv; otp = 3; oa = xb; ob = x0; }
        } else if (t == 1 || t == 4) { // OR family
            if (pa == 0 && pb == 0) { po = inv; otp = 1; oa = x0; ob = xb; }
            else if (pa == 1 && pb == 1) { po = inv ^ 1; otp = 0; oa = x0; ob = xb; }
            else if (pa == 1 && pb == 0) { po = inv ^ 1; otp = 3; oa = xb; ob = x0; }
            else { po = inv ^ 1; otp = 3; oa = x0; ob = xb; }
        } else { // XOR family
            po = pa ^ pb ^ inv; otp = 2; oa = x0; ob = xb;
        }
        pol[k] = (uint8_t)po;
        nt[k] = (uint8_t)otp;
        n0[k] = oa; n1[k] = ob; n2[k] = 0;
    }

    // Active gate list.
 #ifdef DBGT
    auto t_pol = std::chrono::steady_clock::now();
#endif
    std::vector<int> actOrig;
    actOrig.reserve(G);
    std::vector<int> actPos(G, -1);
    for (int p = 0; p < G; ++p) {
        int k = order[p];
        if (active[k]) { actPos[k] = (int)actOrig.size(); actOrig.push_back(k); }
    }
    int GA = (int)actOrig.size();
    std::vector<int> last(GA);
    for (int p = 0; p < GA; ++p) last[p] = p;
    std::vector<int> rr0(GA), rr1(GA), rr2(GA);
    auto resolve = [&](int x) -> int {
        return (x < base) ? x : canon[x - base];
    };
    for (int p = 0; p < GA; ++p) {
        int k = actOrig[p];
        int s0 = resolve(n0[k]), s1 = resolve(n1[k]), s2 = (c.type[k] == 7 ? resolve(n2[k]) : 0);
        rr0[p] = s0; rr1[p] = s1; rr2[p] = s2;
        int ss[3] = {s0, s1, s2};
        int cnt = (c.type[k] == 6) ? 1 : ((c.type[k] == 7) ? 3 : 2);
        if (c.type[k] == 7) cnt = 3;
        for (int z = 0; z < cnt; ++z) {
            int x = ss[z];
            if (x >= base) last[actPos[x - base]] = std::max(last[actPos[x - base]], p);
        }
    }
    std::vector<int> dstSig(F), outSig(O);
    for (int f = 0; f < F; ++f) {
        dstSig[f] = resolve(c.d[f]);
        if (dstSig[f] >= base) last[actPos[dstSig[f] - base]] = GA;
    }
    for (int j = 0; j < O; ++j) {
        outSig[j] = resolve(c.out[j]);
        if (outSig[j] >= base) last[actPos[outSig[j] - base]] = GA;
    }
    std::vector<uint8_t> isShort(GA, 0);
    for (int p = 0; p < GA; ++p)
        if (last[p] < GA && last[p] <= p + RSHORT) isShort[p] = 1;

    // Reusable memory slots for long-lived active gates.
    std::vector<int> relHead(GA + 1, -1), relNext(GA, -1);
    for (int p = 0; p < GA; ++p) if (!isShort[p]) {
        int l = last[p];
        relNext[p] = relHead[l]; relHead[l] = p;
    }
    std::vector<int> longSlot(GA, -1), freeStack;
    freeStack.reserve(GA);
    int nextSlots = 0;
    for (int p = 0; p < GA; ++p) {
        if (!isShort[p]) {
            int sl;
            if (!freeStack.empty()) { sl = freeStack.back(); freeStack.pop_back(); }
            else sl = nextSlots++;
            longSlot[p] = sl;
        }
        for (int u = relHead[p]; u != -1; u = relNext[u]) freeStack.push_back(longSlot[u]);
    }
    int maxslots = base + nextSlots;
    auto sigOff = [&](int x) -> uint32_t {
        if (x < base) return (uint32_t)x * 32;
        int q = actPos[x - base];
        if (isShort[q]) return 0; // not used for mem
        return (uint32_t)(base + longSlot[q]) * 32;
    };
    std::vector<CInst> inst(GA);
    for (int p = 0; p < GA; ++p) {
        int k = actOrig[p];
        auto makeOp = [&](int sig, int curp) -> COp {
            COp o;
            if (sig >= base) {
                int q = actPos[sig - base];
                if (curp - q <= RSHORT) { o.reg = (int8_t)(q % NRING); o.disp = 0; return o; }
            }
            o.reg = -1; o.disp = sigOff(sig); return o;
        };
        CInst gi;
        gi.a = makeOp(rr0[p], p);
        gi.type = nt[k];
        if (nt[k] >= 4) {
            gi.b = makeOp(rr1[p], p);
            gi.c = makeOp(rr2[p], p);
        } else if (nt[k] == 3 || nt[k] <= 2) {
            gi.b = makeOp(rr1[p], p);
            gi.c = { -1, 0 };
        }
        gi.oreg = (int8_t)(p % NRING);
        gi.odisp = isShort[p] ? 0 : (uint32_t)(base + longSlot[p]) * 32;
        inst[p] = gi;
    }
    std::vector<uint32_t> dstOff(F), outOff(O);
    std::vector<uint8_t> dstInv(F), outInv(O);
    auto sigDstOff = [&](int sig) -> uint32_t {
        if (sig < base) return (uint32_t)sig * 4;
        int q = actPos[sig - base];
        return (uint32_t)(base + longSlot[q]) * 4;
    };
    for (int f = 0; f < F; ++f) {
        dstOff[f] = sigDstOff(dstSig[f]);
        int ox = c.d[f];
        dstInv[f] = (uint8_t)((ox >= base) ? pol[ox - base] : 0);
    }
    for (int j = 0; j < O; ++j) {
        outOff[j] = sigDstOff(outSig[j]);
        int ox = c.out[j];
        outInv[j] = (uint8_t)((ox >= base) ? pol[ox - base] : 0);
    }

    std::vector<uint64_t> mixc((size_t)T * O);
    for (int t = 0; t < T; ++t)
        for (int j = 0; j < O; ++j)
            mixc[(size_t)t * O + j] = mix64((uint64_t)t * O + j);

    uint32_t saveDisp = (uint32_t)maxslots * 32;
#ifdef DBGT
    auto t_comp = std::chrono::steady_clock::now();
#endif
    void* jitcode = buildJit2(inst.data(), GA, saveDisp);
#ifdef DBGT
    auto t_prep = std::chrono::steady_clock::now();
#endif
#ifdef DBG2
    auto tm1 = std::chrono::steady_clock::now();
    fprintf(stderr, "DBG2 G=%d GA=%d base=%d maxslots=%d chunks=%d jit=%p\n", G, GA, base, maxslots, (M+255)/256, jitcode);
    for (int p = 0; p < GA && p < 12; ++p) {
        auto& q = inst[p];
        fprintf(stderr, " inst%d k=%d t=%d a=(%d,%u) b=(%d,%u) c=(%d,%u) o=(%d,%u)\n", p, actOrig[p], q.type,
                q.a.reg, q.a.disp, q.b.reg, q.b.disp, q.c.reg, q.c.disp, q.oreg, q.odisp);
    }
    for (int f = 0; f < F && f < 8; ++f) fprintf(stderr, " d%d off %u\n", f, dstOff[f]);
    for (int j = 0; j < O && j < 8; ++j) fprintf(stderr, " o%d off %u\n", j, outOff[j]);
#endif
    void (*jitfn)(uint64_t*) = (void (*)(uint64_t*))jitcode;
    std::vector<uint64_t> result(M);
    int chunks = (M + 255) / 256;
    int nth = 8;
    #pragma omp parallel for num_threads(nth) schedule(static)
    for (int ch = 0; ch < chunks; ++ch)
        evalChunk2(c, ch, inst.data(), GA, base, maxslots, dstOff.data(), dstInv.data(),
                   outOff.data(), outInv.data(), mixc.data(), result.data(), jitfn);
    if (jitcode) VirtualFree(jitcode, 0, MEM_RELEASE);
#ifdef DBGT
    auto t_end = std::chrono::steady_clock::now();
    auto ms=[&](auto a,auto b){return std::chrono::duration<double,std::milli>(b-a).count();};
    fprintf(stderr, "DBGT dfs=%.2f pol=%.2f comp=%.2f jit=%.2f prep=%.2f eval=%.2f\n",
        ms(t_start,t_order), ms(t_order,t_pol), ms(t_pol,t_comp), ms(t_comp,t_prep),
        ms(t_start,t_prep), ms(t_prep,t_end));
#endif
#ifdef DBG2
    auto tm2 = std::chrono::steady_clock::now();
    fprintf(stderr, "DBG2 prep+jit=%.3f eval=%.3f GA=%d\n",
        std::chrono::duration<double,std::milli>(tm1-tm0).count(),
        std::chrono::duration<double,std::milli>(tm2-tm1).count(), GA);
#endif
    return result;
}
