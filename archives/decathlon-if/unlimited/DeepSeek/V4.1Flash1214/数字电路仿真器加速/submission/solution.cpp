#include <cstdint>
#include <vector>
#include <algorithm>
#include <map>
#include <array>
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
#ifdef DBGTC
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
static inline void transpose64(uint64_t* a) {
    static const uint64_t TM[6] = {
        0xAAAAAAAAAAAAAAAAULL, 0xCCCCCCCCCCCCCCCCULL,
        0xF0F0F0F0F0F0F0F0ULL, 0xFF00FF00FF00FF00ULL,
        0xFFFF0000FFFF0000ULL, 0xFFFFFFFF00000000ULL
    };
    for (int s = 0; s < 6; ++s) {
        int j = 1 << s;
        uint64_t MR = TM[s], ML = ~MR;
        for (int base = 0; base < 64; base += 2 * j) {
            for (int i = base; i < base + j; ++i) {
                uint64_t t = ((a[i] >> j) ^ a[i + j]) & ML;
                a[i + j] ^= t;
                a[i] ^= t << j;
            }
        }
    }
}
static inline uint64_t transpose8x8(uint64_t x) {
    x = (x & 0xAA55AA55AA55AA55ULL) | ((x & 0x00AA00AA00AA00AAULL) << 7) | ((x >> 7) & 0x00AA00AA00AA00AAULL);
    x = (x & 0xCCCC3333CCCC3333ULL) | ((x & 0x0000CCCC0000CCCCULL) << 14) | ((x >> 14) & 0x0000CCCC0000CCCCULL);
    x = (x & 0xF0F0F0F00F0F0F0FULL) | ((x & 0x00000000F0F0F0F0ULL) << 28) | ((x >> 28) & 0x00000000F0F0F0F0ULL);
    return x;
}
template<int J>
static inline void transpose_stage4(__m256i* a) {
    static const uint64_t TM[6] = {
        0xAAAAAAAAAAAAAAAAULL, 0xCCCCCCCCCCCCCCCCULL,
        0xF0F0F0F0F0F0F0F0ULL, 0xFF00FF00FF00FF00ULL,
        0xFFFF0000FFFF0000ULL, 0xFFFFFFFF00000000ULL
    };
    int idx = 0;
    for (int j = 1; j < J; j <<= 1) ++idx;
    __m256i MR = _mm256_set1_epi64x((long long)TM[idx]);
    __m256i ML = _mm256_xor_si256(MR, _mm256_set1_epi64x(-1));
    for (int base = 0; base < 64; base += 2 * J) {
        for (int i = base; i < base + J; ++i) {
            __m256i top = a[i], bot = a[i + J];
            __m256i t = _mm256_and_si256(
                _mm256_xor_si256(_mm256_srli_epi64(top, J), bot), ML);
            a[i + J] = _mm256_xor_si256(bot, t);
            a[i] = _mm256_xor_si256(top, _mm256_slli_epi64(t, J));
        }
    }
}
static inline void transpose64_batch4(__m256i* a) {
    transpose_stage4<1>(a);
    transpose_stage4<2>(a);
    transpose_stage4<4>(a);
    transpose_stage4<8>(a);
    transpose_stage4<16>(a);
    transpose_stage4<32>(a);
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

struct ReadTreeData {
    int maxH = 0;
    int W = 0;
    int Nregs = 0;
    std::vector<uint32_t> selWord;   // 64 * maxH
    std::vector<uint32_t> rootWord;  // 64 * W
};

static void evalChunk2(const Circuit& c, int chunk, const CInst* __restrict inst, int Gact,
                       int base, int maxslots, const uint32_t* __restrict dstOff,
                       const uint8_t* __restrict dstInv, const uint32_t* __restrict outOff,
                       const uint8_t* __restrict outInv, const uint64_t* __restrict mixc,
                       uint64_t* __restrict result, void (*jitfn)(uint64_t*),
                       const ReadTreeData* __restrict rd, bool inPlaceFF) {
    const int I = c.I, F = c.F, O = c.O, M = c.M, T = c.T;
    const int W = 4;
    size_t vwords = (size_t)maxslots * W + 40;
    uint64_t* vals = (uint64_t*)_mm_malloc(((vwords * 8 + 31) & ~31ULL), 32);
    uint64_t* nextff = inPlaceFF ? nullptr : (uint64_t*)_mm_malloc((size_t)F * W * 8, 32);
    size_t ibsz = (size_t)T * I * W;
    uint64_t* ibuf = (uint64_t*)_mm_malloc(((ibsz * 8 + 31) & ~31ULL), 32);
    if (!vals || (!inPlaceFF && !nextff) || !ibuf) {
        if (vals) _mm_free(vals);
        if (nextff) _mm_free(nextff);
        if (ibuf) _mm_free(ibuf);
        return;
    }
    memset(vals, 0, vwords * 8);
    for (int w = 0; w < W; ++w) vals[1 * W + w] = ~0ULL;
    uint64_t* sstate = nullptr;
    if (rd && rd->maxH > 0) {
        sstate = (uint64_t*)_mm_malloc((size_t)256 * 64 * 8, 32);
    }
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
#ifdef DBGTC
    double t_read_total = 0;
    double t_state_total = 0, t_code_total = 0, t_out_total = 0;
    double t_jit_total = 0, t_dig_total = 0, t_ff_total = 0;
#endif
    for (int t = 0; t < T; ++t) {
        const uint64_t* inp = ibuf + (size_t)t * I * W;
        for (int i = 0; i < I; ++i) {
            __m256i x = _mm256_loadu_si256((const __m256i*)(inp + (size_t)i * W));
            _mm256_storeu_si256((__m256i*)(vals + (size_t)(2 + i) * W), x);
        }
        if (rd && rd->maxH > 0) {
#ifdef DBGTC
            auto tr0 = std::chrono::steady_clock::now();
#endif
            const int maxH = rd->maxH, RW = rd->W;
#ifdef DBGTC
            auto ts0 = std::chrono::steady_clock::now();
#endif
            // Transpose the 4096 storage flip-flops from bit-sliced to per-simulation words.
            for (int sblk = 0; sblk < 64; ++sblk) {
                const int firstSig = 2 + I + sblk * 64;
                __m256i mat[64];
                for (int i = 0; i < 64; ++i)
                    mat[i] = _mm256_loadu_si256((const __m256i*)(vals + (size_t)(firstSig + i) * W));
                transpose64_batch4(mat);
                for (int lane = 0; lane < 64; ++lane) {
                    uint64_t q4[4];
                    _mm256_storeu_si256((__m256i*)q4, mat[lane]);
                    sstate[(size_t)(0 * 64 + lane) * 64 + sblk] = q4[0];
                    sstate[(size_t)(1 * 64 + lane) * 64 + sblk] = q4[1];
                    sstate[(size_t)(2 * 64 + lane) * 64 + sblk] = q4[2];
                    sstate[(size_t)(3 * 64 + lane) * 64 + sblk] = q4[3];
                }
            }
#ifdef DBGTC
            auto ts1 = std::chrono::steady_clock::now();
            t_state_total += std::chrono::duration<double, std::milli>(ts1 - ts0).count();
#endif
            const uint64_t maskW = (RW == 64) ? ~0ULL : ((1ULL << RW) - 1ULL);
            uint8_t codesAll[4][256];
            auto buildCodes = [&](int g, uint8_t* codes) {
                const uint32_t* sw = rd->selWord.data() + (size_t)g * maxH;
                uint64_t selMask[8][4];
                for (int h = 0; h < maxH; ++h)
                    for (int blk = 0; blk < 4; ++blk)
                        selMask[h][blk] = vals[sw[h] + blk];
                for (int blk = 0; blk < 4; ++blk) {
                    uint8_t* cd = (uint8_t*)codes + blk * 64;
                    for (int sb = 0; sb < 8; ++sb) {
                        uint64_t x = 0;
                        for (int h = 0; h < maxH; ++h)
                            x |= ((selMask[h][blk] >> (sb * 8)) & 0xFFULL) << (h * 8);
                        x = transpose8x8(x);
                        memcpy(cd + sb * 8, &x, 8);
                    }
                }
            };
            const int pack = (RW == 16) ? 4 : ((RW == 32) ? 2 : 1);
            for (int g0 = 0; g0 < 64; g0 += pack) {
                for (int p = 0; p < pack; ++p) buildCodes(g0 + p, codesAll[p]);
#ifdef DBGTC
                auto tc0 = std::chrono::steady_clock::now();
#endif
                __m256i mat[64];
                for (int lane = 0; lane < 64; ++lane) {
                    uint64_t qw[4];
                    for (int blk = 0; blk < 4; ++blk) {
                        int q = blk * 64 + lane;
                        uint64_t combined = 0;
                        for (int p = 0; p < pack; ++p) {
                            uint32_t code = codesAll[p][q];
                            int bitpos = (int)code * RW;
                            int wi = bitpos >> 6, sh = bitpos & 63;
                            uint64_t word = sstate[(size_t)q * 64 + wi] >> sh;
                            if (sh + RW > 64) word |= sstate[(size_t)q * 64 + wi + 1] << (64 - sh);
                            combined |= (word & maskW) << (p * RW);
                        }
                        qw[blk] = combined;
                    }
                    mat[lane] = _mm256_loadu_si256((const __m256i*)qw);
                }
                transpose64_batch4(mat);
                for (int k = 0; k < RW; ++k) {
                    for (int p = 0; p < pack; ++p) {
                        uint64_t outw[4];
                        _mm256_storeu_si256((__m256i*)outw, mat[p * RW + k]);
                        const uint32_t* rw = rd->rootWord.data() + (size_t)(g0 + p) * RW;
                        vals[rw[k] + 0] = outw[0];
                        vals[rw[k] + 1] = outw[1];
                        vals[rw[k] + 2] = outw[2];
                        vals[rw[k] + 3] = outw[3];
                    }
                }
#ifdef DBGTC
                auto tc1 = std::chrono::steady_clock::now();
                t_out_total += std::chrono::duration<double, std::milli>(tc1 - tc0).count();
#endif
            }
#ifdef DBGTC
            auto tr1 = std::chrono::steady_clock::now();
            t_read_total += std::chrono::duration<double, std::milli>(tr1 - tr0).count();
#endif
        }
#ifdef DBGTC
        auto tj0 = std::chrono::steady_clock::now();
#endif
        jitfn(vals);
#ifdef DBGTC
        auto tj1 = std::chrono::steady_clock::now();
        t_jit_total += std::chrono::duration<double, std::milli>(tj1 - tj0).count();
        auto td0 = std::chrono::steady_clock::now();
#endif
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
#ifdef DBGTC
        auto td1 = std::chrono::steady_clock::now();
        t_dig_total += std::chrono::duration<double, std::milli>(td1 - td0).count();
#endif
#ifdef DBGTC
        auto tf0 = std::chrono::steady_clock::now();
#endif
        if (inPlaceFF) {
            int f = 0;
            for (; f + 3 < F; f += 4) {
                __m256i x0 = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f + 0]));
                __m256i x1 = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f + 1]));
                __m256i x2 = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f + 2]));
                __m256i x3 = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f + 3]));
                x0 = _mm256_xor_si256(x0, _mm256_set1_epi64x(-(long long)dstInv[f + 0]));
                x1 = _mm256_xor_si256(x1, _mm256_set1_epi64x(-(long long)dstInv[f + 1]));
                x2 = _mm256_xor_si256(x2, _mm256_set1_epi64x(-(long long)dstInv[f + 2]));
                x3 = _mm256_xor_si256(x3, _mm256_set1_epi64x(-(long long)dstInv[f + 3]));
                _mm256_storeu_si256((__m256i*)(vals + (size_t)(2 + I + f + 0) * W), x0);
                _mm256_storeu_si256((__m256i*)(vals + (size_t)(2 + I + f + 1) * W), x1);
                _mm256_storeu_si256((__m256i*)(vals + (size_t)(2 + I + f + 2) * W), x2);
                _mm256_storeu_si256((__m256i*)(vals + (size_t)(2 + I + f + 3) * W), x3);
            }
            for (; f < F; ++f) {
                __m256i x = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f]));
                x = _mm256_xor_si256(x, _mm256_set1_epi64x(-(long long)dstInv[f]));
                _mm256_storeu_si256((__m256i*)(vals + (size_t)(2 + I + f) * W), x);
            }
        } else {
            int f = 0;
            for (; f + 3 < F; f += 4) {
                __m256i x0 = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f + 0]));
                __m256i x1 = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f + 1]));
                __m256i x2 = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f + 2]));
                __m256i x3 = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f + 3]));
                x0 = _mm256_xor_si256(x0, _mm256_set1_epi64x(-(long long)dstInv[f + 0]));
                x1 = _mm256_xor_si256(x1, _mm256_set1_epi64x(-(long long)dstInv[f + 1]));
                x2 = _mm256_xor_si256(x2, _mm256_set1_epi64x(-(long long)dstInv[f + 2]));
                x3 = _mm256_xor_si256(x3, _mm256_set1_epi64x(-(long long)dstInv[f + 3]));
                _mm256_storeu_si256((__m256i*)(nextff + (size_t)(f + 0) * W), x0);
                _mm256_storeu_si256((__m256i*)(nextff + (size_t)(f + 1) * W), x1);
                _mm256_storeu_si256((__m256i*)(nextff + (size_t)(f + 2) * W), x2);
                _mm256_storeu_si256((__m256i*)(nextff + (size_t)(f + 3) * W), x3);
            }
            for (; f < F; ++f) {
                __m256i x = _mm256_loadu_si256((const __m256i*)(vals + dstOff[f]));
                x = _mm256_xor_si256(x, _mm256_set1_epi64x(-(long long)dstInv[f]));
                _mm256_storeu_si256((__m256i*)(nextff + (size_t)f * W), x);
            }
            for (int f = 0; f < F; ++f) {
                __m256i x = _mm256_loadu_si256((const __m256i*)(nextff + (size_t)f * W));
                _mm256_storeu_si256((__m256i*)(vals + (size_t)(2 + I + f) * W), x);
            }
        }
#ifdef DBGTC
        auto tf1 = std::chrono::steady_clock::now();
        t_ff_total += std::chrono::duration<double, std::milli>(tf1 - tf0).count();
#endif
    }
    for (int q = 0; q < 256; ++q) {
        int m = m0 + q;
        if (m < M) result[m] = H[q];
    }
#ifdef DBGTC
    if (chunk == 0) fprintf(stderr, "DBGTC read=%.3f state=%.3f out=%.3f jit=%.3f dig=%.3f ff=%.3f\n", t_read_total, t_state_total, t_out_total, t_jit_total, t_dig_total, t_ff_total);
#endif
    _mm_free(vals);
    _mm_free(nextff);
    _mm_free(ibuf);
    if (sstate) _mm_free(sstate);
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
    // Build gate dependence metadata.
    std::vector<int> outdeg(G, 0);
    int nMux = 0;
    for (int k = 0; k < G; ++k) {
        int t = c.type[k];
        if (t == 7) nMux++;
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

    bool readEnabled = false;
    std::vector<uint8_t> readGate;
    std::vector<uint8_t> readKeep;
    std::vector<int> rootIdx;
    ReadTreeData rtd;
    std::vector<int> rootGateByOffset;
    if (nMux >= 200000 && F >= 4096 && I == 64) {
        const int storageLo = I + 2, storageHi = I + 2 + 4096;
        std::vector<uint8_t> rh(G, 0);
        auto ch = [&](int x) -> int {
            if (x >= storageLo && x < storageHi) return 0;
            if (x >= base && rh[x - base] > 0) return (int)rh[x - base];
            return -1;
        };
        for (int p = 0; p < G; ++p) {
            int k = order[p];
            if (c.type[k] == 7 && c.in0[k] < base) {
                int h1 = ch(c.in1[k]);
                if (h1 >= 0 && h1 == ch(c.in2[k])) rh[k] = (uint8_t)(h1 + 1);
            }
        }
        for (int maxH = 8; maxH >= 6 && !readEnabled; --maxH) {
        int Nregs = 1 << maxH;
        int RW = 4096 / Nregs;
        if (RW != 16 && RW != 32 && RW != 64) continue;
        bool ok = true;
        std::vector<int> roots;
        for (int k = 0; k < G; ++k) if (rh[k] == maxH) roots.push_back(k);
        if ((int)roots.size() != 64 * RW) continue;
        if (ok) {
            std::vector<uint8_t> tmpRead(G, 0);
            std::vector<int> tmpRootIdx(G, -1), tmpParent(G, -1);
            std::vector<int> leafMap((size_t)roots.size() * Nregs, -1);
            std::map<std::array<int, 8>, std::vector<int>> groups;
            for (int rIdx = 0; rIdx < (int)roots.size() && ok; ++rIdx) {
                int root = roots[rIdx];
                int sel[8];
                for (int h = 0; h < 8; ++h) sel[h] = -1;
                int stU[512], stH[512], stCode[512];
                int top = 0;
                stU[top] = root; stH[top] = maxH; stCode[top] = 0; top++;
                tmpRootIdx[root] = rIdx;
                int nodeCnt = 0, leafCnt = 0;
                while (top > 0 && ok) {
                    --top;
                    int u = stU[top], h = stH[top], code = stCode[top];
                    if (tmpRead[u]) { ok = false; break; }
                    tmpRead[u] = 1; nodeCnt++;
                    if (c.type[u] != 7) { ok = false; break; }
                    int s = c.in0[u];
                    if (s >= base) { ok = false; break; }
                    if (sel[h - 1] < 0) sel[h - 1] = s;
                    else if (sel[h - 1] != s) { ok = false; break; }
                    if (h == 1) {
                        int x = c.in1[u], y = c.in2[u];
                        if (x < storageLo || x >= storageHi || y < storageLo || y >= storageHi) { ok = false; break; }
                        leafMap[(size_t)rIdx * Nregs + code * 2 + 0] = x - storageLo;
                        leafMap[(size_t)rIdx * Nregs + code * 2 + 1] = y - storageLo;
                        leafCnt += 2;
                    } else {
                        int x = c.in1[u], y = c.in2[u];
                        if (x < base || y < base) { ok = false; break; }
                        int xv = x - base, yv = y - base;
                        if (rh[xv] != h - 1 || rh[yv] != h - 1) { ok = false; break; }
                        if (tmpParent[xv] != -1 || tmpParent[yv] != -1) { ok = false; break; }
                        tmpParent[xv] = u; tmpParent[yv] = u;
                        stU[top] = yv; stH[top] = h - 1; stCode[top] = code * 2 + 1; top++;
                        stU[top] = xv; stH[top] = h - 1; stCode[top] = code * 2 + 0; top++;
                    }
                }
                if (!ok || nodeCnt != Nregs - 1 || leafCnt != Nregs) { ok = false; break; }
                std::array<int, 8> key;
                key.fill(-1);
                for (int h = 0; h < maxH; ++h) key[h] = sel[h];
                groups[key].push_back(rIdx);
            }
        if (ok && groups.size() != 64) ok = false;
#ifdef DBGT
        fprintf(stderr, "DBGT detect1 maxH=%d RW=%d roots=%zu groups=%zu ok=%d\n", maxH, RW, roots.size(), groups.size(), (int)ok);
#endif
            std::vector<uint32_t> selWord((size_t)64 * maxH, 0);
            std::vector<int> byOffset((size_t)64 * RW, -1);
            if (ok) {
                int gi = 0;
                for (auto& kv : groups) {
                    if ((int)kv.second.size() != RW) { ok = false; break; }
                    for (int h = 0; h < maxH; ++h) {
                        int sig = kv.first[h];
                        if (sig < 0 || sig >= base) { ok = false; break; }
                        selWord[(size_t)gi * maxH + h] = (uint32_t)sig * 4;
                    }
                    if (!ok) break;
                    std::vector<uint8_t> seen(RW, 0);
                    for (int rIdx : kv.second) {
                        int off = leafMap[(size_t)rIdx * Nregs + 0];
                        if (off < 0 || off >= RW || seen[off]) { ok = false; break; }
                        seen[off] = 1;
                        for (int code = 0; code < Nregs; ++code) {
                            if (leafMap[(size_t)rIdx * Nregs + code] != code * RW + off) { ok = false; break; }
                        }
                        if (!ok) break;
                        byOffset[(size_t)gi * RW + off] = roots[rIdx];
                    }
                    if (!ok) break;
                    ++gi;
                }
                if (gi != 64) ok = false;
            }
#ifdef DBGT
            fprintf(stderr, "DBGT detect2 ok=%d\n", (int)ok);
#endif
            // Validate consumers of read-tree nodes.
            std::vector<uint8_t> tmpKeep;
            if (ok) {
                std::vector<uint8_t> cons(G, 0), tmpTap(G, 0);
                tmpKeep.assign(G, 0);
                for (int k = 0; k < G && ok; ++k) {
                    int cnt = (c.type[k] == 6 ? 1 : (c.type[k] == 7 ? 3 : 2));
                    int xs[3] = {c.in0[k], c.in1[k], c.in2[k]};
                    for (int z = 0; z < cnt; ++z) {
                        int x = xs[z];
                        if (x < base) continue;
                        int q = x - base;
                        if (!tmpRead[q]) continue;
                        if (tmpRead[k]) {
                            if (tmpRootIdx[q] >= 0 || tmpParent[q] != k) { ok = false; break; }
                            if (++cons[q] > 1) { ok = false; break; }
                        } else {
                            if (tmpRootIdx[q] < 0) tmpTap[q] = 1;
                        }
                    }
                }
                for (int f = 0; f < F && ok; ++f) {
                    int x = c.d[f];
                    if (x >= base) {
                        int q = x - base;
                        if (tmpRead[q] && tmpRootIdx[q] < 0) tmpTap[q] = 1;
                    }
                }
                for (int j = 0; j < O && ok; ++j) {
                    int x = c.out[j];
                    if (x >= base) {
                        int q = x - base;
                        if (tmpRead[q] && tmpRootIdx[q] < 0) tmpTap[q] = 1;
                    }
                }
                if (ok) {
                    std::vector<int> st;
                    for (int q = 0; q < G; ++q) if (tmpTap[q] && tmpRead[q] && tmpRootIdx[q] < 0 && !tmpKeep[q]) {
                        st.push_back(q);
                        tmpKeep[q] = 1;
                        while (!st.empty()) {
                            int u = st.back(); st.pop_back();
                            int t = c.type[u];
                            int cnt = (t == 6 ? 1 : (t == 7 ? 3 : 2));
                            int xs[3] = {c.in0[u], c.in1[u], c.in2[u]};
                            for (int z = 0; z < cnt; ++z) {
                                int x = xs[z];
                                if (x < base) continue;
                                int v = x - base;
                                if (tmpRead[v] && tmpRootIdx[v] < 0 && !tmpKeep[v]) {
                                    tmpKeep[v] = 1;
                                    st.push_back(v);
                                }
                            }
                        }
                    }
                }
                long long totalRead = 0;
                for (int k = 0; k < G; ++k) totalRead += tmpRead[k];
                if (totalRead != 64LL * RW * (Nregs - 1)) ok = false;
#ifdef DBGT
                fprintf(stderr, "DBGT detect3 ok=%d totalRead=%lld\n", (int)ok, totalRead);
#endif
            }
            if (ok) {
                readEnabled = true;
                readGate.swap(tmpRead);
                readKeep.swap(tmpKeep);
                rootIdx.swap(tmpRootIdx);
                rtd.maxH = maxH; rtd.W = RW; rtd.Nregs = Nregs;
                rtd.selWord = std::move(selWord);
                rootGateByOffset = std::move(byOffset);
            }
        }
        }
    }
#ifdef DBGT
    fprintf(stderr, "DBGT readEnabled=%d maxH=%d W=%d nMux=%d\n", (int)readEnabled, rtd.maxH, rtd.W, nMux);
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
        if (readEnabled && readGate[k]) {
            if (rootIdx[k] >= 0) {
                pol[k] = 0;
                active[k] = 0;
                canon[k] = base + k;
                continue;
            }
            if (!readKeep[k]) {
                pol[k] = 0;
                active[k] = 0;
                canon[k] = 0;
                continue;
            }
        }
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
    auto isExt = [&](int x) -> bool {
        return readEnabled && x >= base && rootIdx[x - base] >= 0;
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
            if (x >= base && !isExt(x)) last[actPos[x - base]] = std::max(last[actPos[x - base]], p);
        }
    }
    std::vector<int> dstSig(F), outSig(O);
    for (int f = 0; f < F; ++f) {
        dstSig[f] = resolve(c.d[f]);
        if (dstSig[f] >= base && !isExt(dstSig[f])) last[actPos[dstSig[f] - base]] = GA;
    }
    for (int j = 0; j < O; ++j) {
        outSig[j] = resolve(c.out[j]);
        if (outSig[j] >= base && !isExt(outSig[j])) last[actPos[outSig[j] - base]] = GA;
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
    int extCount = readEnabled ? (int)rootGateByOffset.size() : 0;
    int maxslots = base + nextSlots + extCount;
    auto sigOff = [&](int x) -> uint32_t {
        if (x < base) return (uint32_t)x * 32;
        if (isExt(x)) return (uint32_t)(base + nextSlots + rootIdx[x - base]) * 32;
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
                if (isExt(sig)) { o.reg = -1; o.disp = sigOff(sig); return o; }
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
    bool inPlaceFF = true;
    for (int f = 0; f < F; ++f)
        if (dstSig[f] >= I + 2 && dstSig[f] < I + 2 + F) { inPlaceFF = false; break; }
    auto sigDstOff = [&](int sig) -> uint32_t {
        if (sig < base) return (uint32_t)sig * 4;
        if (isExt(sig)) return (uint32_t)(base + nextSlots + rootIdx[sig - base]) * 4;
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

    if (readEnabled) {
        rtd.rootWord.resize((size_t)64 * rtd.W);
        for (size_t idx = 0; idx < rootGateByOffset.size(); ++idx) {
            int k = rootGateByOffset[idx];
            int slot = base + nextSlots + rootIdx[k];
            rtd.rootWord[idx] = (uint32_t)slot * 4;
        }
    }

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
    int nth = readEnabled ? 16 : ((G < 10000) ? 16 : 8);
    #pragma omp parallel for num_threads(nth) schedule(static)
    for (int ch = 0; ch < chunks; ++ch)
        evalChunk2(c, ch, inst.data(), GA, base, maxslots, dstOff.data(), dstInv.data(),
                   outOff.data(), outInv.data(), mixc.data(), result.data(), jitfn,
                   readEnabled ? &rtd : nullptr, inPlaceFF);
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
