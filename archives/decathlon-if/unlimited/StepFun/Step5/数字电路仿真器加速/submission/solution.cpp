#include <cstdint>
#include <vector>
#include <algorithm>
#include <cstring>
#include <immintrin.h>
#include <omp.h>
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#undef far

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

namespace {
inline uint64_t finalizeMix(uint64_t z) {
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}
inline uint64_t mix64(uint64_t z) { return finalizeMix(z + 0x9E3779B97F4A7C15ULL); }
inline uint64_t nextRand(uint64_t &s) { return finalizeMix(s += 0x9E3779B97F4A7C15ULL); }

inline void transpose64(uint64_t *a) {
    static constexpr uint64_t masks[6] = {
        0x5555555555555555ULL, 0x3333333333333333ULL,
        0x0F0F0F0F0F0F0F0FULL, 0x00FF00FF00FF00FFULL,
        0x0000FFFF0000FFFFULL, 0x00000000FFFFFFFFULL
    };
    for (int j = 0; j < 6; ++j) {
        const int m = 1 << j;
        const uint64_t mask = masks[j];
        for (int k = 0; k < 64; k += m << 1) {
            for (int i = 0; i < m; ++i) {
                uint64_t t = ((a[k+i] >> m) ^ a[k+m+i]) & mask;
                a[k+i] ^= t << m;
                a[k+m+i] ^= t;
            }
        }
    }
}

struct alignas(32) Vec { __m256i x; };
struct Mask2 { __m256i lo, hi; };
static const Mask2 *getMasks() {
    static Mask2 tab[256];
    static bool init = false;
    if (!init) {
        for (int x = 0; x < 256; ++x) {
            uint64_t lo[4] = {}, hi[4] = {};
            for (int b = 0; b < 8; ++b) if (x & (1 << b)) {
                if (b < 4) lo[b] = ~0ULL; else hi[b-4] = ~0ULL;
            }
            tab[x].lo = _mm256_loadu_si256((const __m256i*)lo);
            tab[x].hi = _mm256_loadu_si256((const __m256i*)hi);
        }
        init = true;
    }
    return tab;
}

struct Run { int type, begin, end; };
struct Ins { uint32_t mem; uint8_t op, d, a, b, c; uint8_t pad[3]; };
struct Program {
    std::vector<Run> runs;
    std::vector<uint32_t> a, b, c, dst;
    std::vector<uint8_t> typ;
    std::vector<uint8_t> root;
    std::vector<int> uses;
    std::vector<uint32_t> dslot, oslot;
};

static void makeProgram(const Circuit &c, const std::vector<int> &order,
                        const std::vector<int> &lastUse,
                        const std::vector<int> &gateSlot,
                        int bank, Program &p) {
    const int G = c.G;
    const int signalBase = c.I + c.F + 2;
    p.a.resize(G); p.b.resize(G); p.c.resize(G); p.dst.resize(G); p.typ.resize(G);
    p.root.assign(G, 0); p.uses.assign(G, 0);
    std::vector<int> posOf(G);
    for (int pos = 0; pos < G; ++pos) posOf[order[pos]] = pos;
    for (int pos = 0; pos < G; ++pos) {
        int k = order[pos];
        int x = c.in0[k], y = c.in1[k], z = c.in2[k];
        if (x >= signalBase) ++p.uses[posOf[x-signalBase]];
        if (c.type[k] != 6 && y >= signalBase && y != x) ++p.uses[posOf[y-signalBase]];
        if (c.type[k] == 7 && z >= signalBase && z != x && z != y) ++p.uses[posOf[z-signalBase]];
    }
    for (int s : c.d) if (s >= signalBase) p.root[posOf[s-signalBase]] = 1;
    for (int s : c.out) if (s >= signalBase) p.root[posOf[s-signalBase]] = 1;
    p.dslot.resize(c.F); p.oslot.resize(c.O);
    const int piBase = 2;
    const int ffBase = piBase + c.I;
    auto slotOf = [&](int s) -> uint32_t {
        if (s < 2) return (uint32_t)s;
        if (s < ffBase) return (uint32_t)(piBase + (s - 2));
        if (s < signalBase) return (uint32_t)(ffBase + (s - (c.I+2)) + bank * c.F);
        return (uint32_t)gateSlot[s - signalBase];
    };
    for (int pos = 0; pos < G; ++pos) {
        int k = order[pos];
        p.a[pos] = slotOf(c.in0[k]);
        p.b[pos] = c.type[k] == 6 ? 0u : slotOf(c.in1[k]);
        p.c[pos] = c.type[k] == 7 ? slotOf(c.in2[k]) : 0u;
        p.dst[pos] = (uint32_t)gateSlot[k];
        p.typ[pos] = c.type[k];
    }
    for (int f = 0; f < c.F; ++f) p.dslot[f] = slotOf(c.d[f]);
    for (int j = 0; j < c.O; ++j) p.oslot[j] = slotOf(c.out[j]);
}

static std::vector<Ins> buildIns(const Circuit &c, const Program &p,
                                 int slotCount) {
    const int G = c.G;
    std::vector<int> last(slotCount, 0);
    for (int k = 0; k < G; ++k) {
        last[p.a[k]] = std::max(last[p.a[k]], k);
        if (p.typ[k] != 6) last[p.b[k]] = std::max(last[p.b[k]], k);
        if (p.typ[k] == 7) last[p.c[k]] = std::max(last[p.c[k]], k);
        last[p.dst[k]] = std::max(last[p.dst[k]], k);
    }
    std::vector<int> loc(slotCount, -1), owner(16, -1), remaining(slotCount, 0);
    for (int k = 0; k < G; ++k) {
        int inputs[3] = {(int)p.a[k], (int)p.b[k], (int)p.c[k]};
        int ninputs = p.typ[k] == 6 ? 1 : (p.typ[k] == 7 ? 3 : 2);
        for (int z = 0; z < ninputs; ++z) {
            int s = inputs[z]; bool dup = false;
            for (int y = 0; y < z; ++y) if (inputs[y] == s) dup = true;
            if (!dup && p.dst[k] != (uint32_t)s) ++remaining[s];
        }
    }
    std::vector<Ins> code; code.reserve((size_t)G * 2);
    auto alloc = [&](int r0, int r1, int r2) -> int {
        int r = 0;
        while (r < 16 && owner[r] != -1) ++r;
        if (r == 16) {
            int far = -1;
            for (int q = 0; q < 16; ++q) if (q != r0 && q != r1 && q != r2) {
                if (far < 0 || remaining[owner[q]] > remaining[owner[far]]) far = q;
            }
            r = far;
            int s = owner[r];
            code.push_back({(uint32_t)s, 9, 0, (uint8_t)r, 0, 0, {0,0,0}});
            loc[s] = -1; owner[r] = -1;
        }
        return r;
    };
    auto need = [&](int s, int r0, int r1) -> int {
        if (loc[s] >= 0) return loc[s];
        int r = alloc(r0, r1, -1);
        code.push_back({(uint32_t)s, 8, (uint8_t)r, 0, 0, 0, {0,0,0}});
        loc[s] = r; owner[r] = s;
        return r;
    };
    for (int k = 0; k < G; ++k) {
        int ra = need(p.a[k], -1, -1);
        int rb = ra;
        if (p.typ[k] != 6) rb = need(p.b[k], ra, -1);
        int rc = rb;
        if (p.typ[k] == 7) rc = need(p.c[k], ra, rb);
        int rd = alloc(ra, rb, rc);
        code.push_back({0, p.typ[k], (uint8_t)rd, (uint8_t)ra, (uint8_t)rb, (uint8_t)rc, {0,0,0}});
        int ds = p.dst[k];
        loc[ds] = rd; owner[rd] = ds;
        remaining[ds] = p.uses[k] + (p.root[k] ? 1 : 0);
        if (p.uses[k] == 0) {
            code.push_back({(uint32_t)ds, 9, 0, (uint8_t)rd, 0, 0, {0,0,0}});
            owner[rd] = -1; loc[ds] = -1;
        }
        int inputs[3] = {(int)p.a[k], (int)p.b[k], (int)p.c[k]};
        int ninputs = p.typ[k] == 6 ? 1 : (p.typ[k] == 7 ? 3 : 2);
        for (int z = 0; z < ninputs; ++z) {
            int s = inputs[z];
            bool dup = false;
            for (int y = 0; y < z; ++y) if (inputs[y] == s) dup = true;
            if (!dup && --remaining[s] == 0 && loc[s] >= 0) {
                int r = loc[s]; owner[r] = -1; loc[s] = -1;
            }
        }
    }
    for (int r = 0; r < 16; ++r) if (owner[r] >= 0)
        code.push_back({(uint32_t)owner[r], 9, 0, (uint8_t)r, 0, 0, {0,0,0}});
    return code;
}

inline void evalRun(const Program &p, const Run &r, Vec *v) {
    const uint32_t *a = p.a.data(), *b = p.b.data(), *cc = p.c.data(), *d = p.dst.data();
    int k = r.begin;
    switch (r.type) {
        case 0:
            for (; k + 4 <= r.end; k += 4) {
                v[d[k]].x = _mm256_and_si256(v[a[k]].x, v[b[k]].x);
                v[d[k+1]].x = _mm256_and_si256(v[a[k+1]].x, v[b[k+1]].x);
                v[d[k+2]].x = _mm256_and_si256(v[a[k+2]].x, v[b[k+2]].x);
                v[d[k+3]].x = _mm256_and_si256(v[a[k+3]].x, v[b[k+3]].x);
            }
            for (; k < r.end; ++k) v[d[k]].x = _mm256_and_si256(v[a[k]].x, v[b[k]].x);
            break;
        case 1:
            for (; k + 4 <= r.end; k += 4) {
                v[d[k]].x = _mm256_or_si256(v[a[k]].x, v[b[k]].x);
                v[d[k+1]].x = _mm256_or_si256(v[a[k+1]].x, v[b[k+1]].x);
                v[d[k+2]].x = _mm256_or_si256(v[a[k+2]].x, v[b[k+2]].x);
                v[d[k+3]].x = _mm256_or_si256(v[a[k+3]].x, v[b[k+3]].x);
            }
            for (; k < r.end; ++k) v[d[k]].x = _mm256_or_si256(v[a[k]].x, v[b[k]].x);
            break;
        case 2:
            for (; k + 4 <= r.end; k += 4) {
                v[d[k]].x = _mm256_xor_si256(v[a[k]].x, v[b[k]].x);
                v[d[k+1]].x = _mm256_xor_si256(v[a[k+1]].x, v[b[k+1]].x);
                v[d[k+2]].x = _mm256_xor_si256(v[a[k+2]].x, v[b[k+2]].x);
                v[d[k+3]].x = _mm256_xor_si256(v[a[k+3]].x, v[b[k+3]].x);
            }
            for (; k < r.end; ++k) v[d[k]].x = _mm256_xor_si256(v[a[k]].x, v[b[k]].x);
            break;
        case 3:
            for (; k < r.end; ++k) v[d[k]].x = _mm256_xor_si256(_mm256_and_si256(v[a[k]].x, v[b[k]].x), _mm256_set1_epi64x(-1));
            break;
        case 4:
            for (; k < r.end; ++k) v[d[k]].x = _mm256_xor_si256(_mm256_or_si256(v[a[k]].x, v[b[k]].x), _mm256_set1_epi64x(-1));
            break;
        case 5:
            for (; k < r.end; ++k) v[d[k]].x = _mm256_xor_si256(_mm256_xor_si256(v[a[k]].x, v[b[k]].x), _mm256_set1_epi64x(-1));
            break;
        case 6:
            for (; k < r.end; ++k) v[d[k]].x = _mm256_xor_si256(v[a[k]].x, _mm256_set1_epi64x(-1));
            break;
        case 7:
            for (; k < r.end; ++k) {
                __m256i s = v[a[k]].x, x = v[b[k]].x, y = v[cc[k]].x;
                v[d[k]].x = _mm256_xor_si256(x, _mm256_and_si256(_mm256_xor_si256(x, y), s));
            }
            break;
    }
}
inline void executeIns(const std::vector<Ins> &code, Vec *v) {
    __m256i r[16];
    const __m256i ones = _mm256_set1_epi64x(-1);
    for (const Ins &i : code) {
        switch (i.op) {
            case 8: r[i.d] = v[i.mem].x; break;
            case 9: v[i.mem].x = r[i.a]; break;
            case 0: r[i.d] = _mm256_and_si256(r[i.a], r[i.b]); break;
            case 1: r[i.d] = _mm256_or_si256(r[i.a], r[i.b]); break;
            case 2: r[i.d] = _mm256_xor_si256(r[i.a], r[i.b]); break;
            case 3: r[i.d] = _mm256_xor_si256(_mm256_and_si256(r[i.a], r[i.b]), ones); break;
            case 4: r[i.d] = _mm256_xor_si256(_mm256_or_si256(r[i.a], r[i.b]), ones); break;
            case 5: r[i.d] = _mm256_xor_si256(_mm256_xor_si256(r[i.a], r[i.b]), ones); break;
            case 6: r[i.d] = _mm256_xor_si256(r[i.a], ones); break;
            case 7: r[i.d] = _mm256_xor_si256(r[i.b], _mm256_and_si256(_mm256_xor_si256(r[i.b], r[i.c]), r[i.a])); break;
        }
    }
}
}

struct JitBuilder {
    std::vector<uint8_t> code;
    long loads = 0, stores = 0, regOps = 0, memOps = 0;
    void b(uint8_t x) { code.push_back(x); }
    void imm(uint32_t x) { b(x); b(x >> 8); b(x >> 16); b(x >> 24); }
    void vexReg(uint8_t op, int dr, int s1, int s2) {
        ++regOps;
        if (dr < 8 && s2 < 8) {
            b(0xC5); b(0x80 | (((~s1) & 15) << 3) | 0x04 | 0x01);
        } else {
            b(0xC4);
            b((dr < 8 ? 0x80 : 0) | 0x40 | (s2 < 8 ? 0x20 : 0) | 0x01);
            b(0x80 | (((~s1) & 15) << 3) | 0x04 | 0x01);
        }
        b(op); b(0xC0 | ((dr & 7) << 3) | (s2 & 7));
    }
    void vexMem(uint8_t op, int dr, bool rsp, uint32_t disp) {
        if (dr < 8) b(0xC5); else {
            b(0xC4); b((dr < 8 ? 0x80 : 0) | 0x40 | 0x20 | 0x01);
        }
        b(0x80 | 0x78 | 0x04 | 0x02);
        b(op);
        b(0x80 | ((dr & 7) << 3) | (rsp ? 4 : 1));
        if (rsp) b(0x24);
        imm(disp);
    }
    void load(int r, uint32_t disp) { ++loads; vexMem(0x6F, r, false, disp); }
    void memSrc(uint8_t op, int dr, int s1, uint32_t disp) {
        ++memOps;
        if (dr < 8) b(0xC5); else {
            b(0xC4); b((dr < 8 ? 0x80 : 0) | 0x40 | 0x20 | 0x01);
        }
        b(0x80 | (((~s1) & 15) << 3) | 0x04 | 0x01);
        b(op); b(0x80 | ((dr & 7) << 3) | 1); imm(disp);
    }
    void store(uint32_t disp, int r) { ++stores; vexMem(0x7F, r, false, disp); }
    void save(int r, uint32_t disp) { vexMem(0x7F, r, true, disp); }
    void restore(int r, uint32_t disp) { vexMem(0x6F, r, true, disp); }
};

struct JitCode { void *mem = nullptr; size_t size = 0; };

static JitCode buildJitFast(const Circuit &c, const Program &p) {
    JitBuilder j;
    j.code.reserve((size_t)c.G * 28 + (size_t)c.F * 24 + 1024);
    j.b(0x48); j.b(0x81); j.b(0xEC); j.imm(320);
    for (int r = 6; r < 16; ++r) j.save(r, (r-6)*32);
    j.vexReg(0x76, 15, 15, 15);
    int slots = 0;
    for (uint32_t s : p.a) slots = std::max(slots, (int)s+1);
    for (uint32_t s : p.b) slots = std::max(slots, (int)s+1);
    for (uint32_t s : p.c) slots = std::max(slots, (int)s+1);
    for (uint32_t s : p.dst) slots = std::max(slots, (int)s+1);
    std::vector<int> loc(slots, -1), owner(16, -1), remaining(slots, 0);
    std::vector<int> valCount(c.G, 0), memCount(slots, 0), producer(slots);
    for (int s = 0; s < slots; ++s) producer[s] = -s-1;
    for (int k = 0; k < c.G; ++k) {
        int in[3] = {(int)p.a[k], (int)p.b[k], (int)p.c[k]};
        int ni = p.typ[k] == 6 ? 1 : (p.typ[k] == 7 ? 3 : 2);
        for (int z = 0; z < ni; ++z) {
            int s = in[z]; bool dup = false;
            for (int y = 0; y < z; ++y) if (in[y] == s) dup = true;
            if (!dup) { int id = producer[s]; if (id >= 0) ++valCount[id]; else ++memCount[-id-1]; }
        }
        producer[p.dst[k]] = k;
    }
    for (int k = 0; k < c.G; ++k) if (p.root[k] && p.uses[k] > 0) ++valCount[k];
    std::vector<int> valOff(c.G + 1, 0), memOff(slots + 1, 0);
    for (int k = 0; k < c.G; ++k) valOff[k+1] = valOff[k] + valCount[k];
    for (int s = 0; s < slots; ++s) memOff[s+1] = memOff[s] + memCount[s];
    std::vector<int> valList(valOff[c.G]), memList(memOff[slots]);
    std::vector<int> fillVal = valOff, fillMem = memOff;
    for (int s = 0; s < slots; ++s) producer[s] = -s-1;
    for (int k = 0; k < c.G; ++k) {
        int in[3] = {(int)p.a[k], (int)p.b[k], (int)p.c[k]};
        int ni = p.typ[k] == 6 ? 1 : (p.typ[k] == 7 ? 3 : 2);
        for (int z = 0; z < ni; ++z) {
            int s = in[z]; bool dup = false;
            for (int y = 0; y < z; ++y) if (in[y] == s) dup = true;
            if (!dup) { int id = producer[s]; if (id >= 0) valList[fillVal[id]++] = k; else memList[fillMem[-id-1]++] = k; }
        }
        producer[p.dst[k]] = k;
    }
    for (int k = 0; k < c.G; ++k) if (p.root[k] && p.uses[k] > 0) valList[fillVal[k]++] = c.G;
    std::vector<int> valIdx = valOff, memIdx = memOff, ownerId(16, -1), curId(slots);
    for (int s = 0; s < slots; ++s) curId[s] = -s-1;
    auto nextUse = [&](int id) -> int {
        if (id >= 0) return valIdx[id] < valOff[id+1] ? valList[valIdx[id]] : 0x3fffffff;
        int s = -id-1; return memIdx[s] < memOff[s+1] ? memList[memIdx[s]] : 0x3fffffff;
    };
    for (int k = 0; k < c.G; ++k) {
        int in[3] = {(int)p.a[k], (int)p.b[k], (int)p.c[k]};
        int ni = p.typ[k] == 6 ? 1 : (p.typ[k] == 7 ? 3 : 2);
        for (int z = 0; z < ni; ++z) if (in[z] != (int)p.dst[k]) ++remaining[in[z]];
    }
    owner[15] = -2; ownerId[15] = -2;
    auto alloc = [&](int r0, int r1, int r2) -> int {
        int r = 0; while (r < 15 && owner[r] != -1) ++r;
        if (r == 15) {
            int far = -1;
            for (int q = 0; q < 15; ++q) if (q != r0 && q != r1 && q != r2)
                if (far < 0 || nextUse(ownerId[q]) > nextUse(ownerId[far])) far = q;
            r = far; int s = owner[r]; j.store((uint32_t)s*32, r);
            loc[s] = -1; owner[r] = -1; ownerId[r] = -1;
        }
        return r;
    };
    auto getReg = [&](int s, int r0, int r1) -> int {
        if (loc[s] >= 0) return loc[s];
        int r = alloc(r0, r1, -1); j.load(r, (uint32_t)s*32);
        loc[s] = r; owner[r] = s; ownerId[r] = curId[s]; return r;
    };
    for (int k = 0; k < c.G; ++k) {
        int sa = p.a[k], sb = p.b[k], sc = p.c[k], ds = p.dst[k];
        int ra = loc[sa], rb = loc[sb], rc = loc[sc];
        int rd;
        if (p.typ[k] == 7) {
            if (rb < 0 && rc < 0) rb = getReg(sb, -1, -1);
            rd = alloc(ra, rb, rc);
            if (rb >= 0 && rc >= 0) j.vexReg(0xEF, rd, rb, rc);
            else if (rb >= 0) j.memSrc(0xEF, rd, rb, (uint32_t)sc*32);
            else j.memSrc(0xEF, rd, rc, (uint32_t)sb*32);
            if (ra >= 0) j.vexReg(0xDB, rd, rd, ra);
            else j.memSrc(0xDB, rd, rd, (uint32_t)sa*32);
            if (rb >= 0) j.vexReg(0xEF, rd, rb, rd);
            else j.memSrc(0xEF, rd, rd, (uint32_t)sb*32);
        } else if (p.typ[k] == 6) {
            rd = alloc(-1, -1, -1);
            if (ra >= 0) j.vexReg(0xEF, rd, ra, 15);
            else j.memSrc(0xEF, rd, 15, (uint32_t)sa*32);
        } else {
            if (ra < 0 && rb < 0) ra = getReg(sa, -1, -1);
            rd = alloc(ra, rb, -1);
            uint8_t op = (p.typ[k] == 0 || p.typ[k] == 3) ? 0xDB : (p.typ[k] == 1 || p.typ[k] == 4) ? 0xEB : 0xEF;
            if (ra >= 0 && rb >= 0) j.vexReg(op, rd, ra, rb);
            else if (ra >= 0) j.memSrc(op, rd, ra, (uint32_t)sb*32);
            else j.memSrc(op, rd, rb, (uint32_t)sa*32);
            if (p.typ[k] >= 3) j.vexReg(0xEF, rd, rd, 15);
        }
        loc[ds] = rd; owner[rd] = ds; ownerId[rd] = k; curId[ds] = k;
        remaining[ds] = p.uses[k] + (p.root[k] ? 1 : 0);
        if (p.uses[k] == 0) { j.store((uint32_t)ds*32, rd); owner[rd] = -1; ownerId[rd] = -1; loc[ds] = -1; }
        int in[3] = {sa, sb, sc};
        int ni = p.typ[k] == 6 ? 1 : (p.typ[k] == 7 ? 3 : 2);
        for (int z = 0; z < ni; ++z) {
            int s = in[z]; bool dup = false;
            for (int y = 0; y < z; ++y) if (in[y] == s) dup = true;
            if (!dup) {
                int id = curId[s]; if (id >= 0) ++valIdx[id]; else ++memIdx[-id-1];
                if (--remaining[s] == 0 && loc[s] >= 0) {
                    int r = loc[s]; owner[r] = -1; ownerId[r] = -1; loc[s] = -1;
                }
            }
        }
    }
    for (int r = 0; r < 15; ++r) if (owner[r] >= 0) j.store((uint32_t)owner[r]*32, r);
    for (int r = 6; r < 16; ++r) j.restore(r, (r-6)*32);
    j.b(0x48); j.b(0x81); j.b(0xC4); j.imm(320); j.b(0xC3);
    size_t sz = (j.code.size() + 4095) & ~(size_t)4095;
    void *m = VirtualAlloc(nullptr, sz, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (m) {
        memcpy(m, j.code.data(), j.code.size()); DWORD old;
        if (VirtualProtect(m, sz, PAGE_EXECUTE_READ, &old)) {
            FlushInstructionCache(GetCurrentProcess(), m, j.code.size()); return {m, sz};
        }
        VirtualFree(m, 0, MEM_RELEASE);
    }
    return {};
}

std::vector<uint64_t> simulate(const Circuit &c) {
    const Mask2 *masks = getMasks();
    const int G = c.G;
    const int signalBase = c.I + c.F + 2;
    std::vector<uint64_t> result(c.M, 0);

    // Build the dependency graph and a type-clustered topological order.
    std::vector<int> indeg(G, 0);
    std::vector<int> off(G + 1, 0);
    int muxCount = 0, andCount = 0, xorCount = 0;
    for (int k = 0; k < G; ++k) {
        if (c.type[k] == 7) ++muxCount;
        if (c.type[k] == 0) ++andCount;
        if (c.type[k] == 2) ++xorCount;
        int x = c.in0[k], y = c.in1[k], z = c.in2[k];
        int n = 0;
        if (x >= signalBase) ++n;
        if (c.type[k] != 6 && y >= signalBase && y != x) ++n;
        if (c.type[k] == 7 && z >= signalBase && z != x && z != y) ++n;
        indeg[k] = n;
        if (x >= signalBase) ++off[x - signalBase + 1];
        if (c.type[k] != 6 && y >= signalBase && y != x) ++off[y - signalBase + 1];
        if (c.type[k] == 7 && z >= signalBase && z != x && z != y) ++off[z - signalBase + 1];
    }
    for (int i = 0; i < G; ++i) off[i+1] += off[i];
    std::vector<int> adj(off[G]);
    {
        std::vector<int> cur = off;
        for (int k = 0; k < G; ++k) {
            int x = c.in0[k], y = c.in1[k], z = c.in2[k];
            if (x >= signalBase) adj[cur[x-signalBase]++] = k;
            if (c.type[k] != 6 && y >= signalBase && y != x) adj[cur[y-signalBase]++] = k;
            if (c.type[k] == 7 && z >= signalBase && z != x && z != y) adj[cur[z-signalBase]++] = k;
        }
    }
    std::vector<int> ready; ready.reserve(G);
    for (int k = 0; k < G; ++k) if (!indeg[k]) ready.push_back(k);
    std::vector<int> order; order.reserve(G);
    std::vector<Run> runs;
    bool lifo = true;
    if (muxCount * 2 > G) {
        std::vector<uint8_t> vis(G, 0);
        std::vector<std::pair<int,int>> st; st.reserve(64);
        std::vector<int> starts;
        std::vector<uint8_t> isroot(G, 0);
        for (int x : c.d) if (x >= signalBase) isroot[x-signalBase] = 1;
        for (int x : c.out) if (x >= signalBase) isroot[x-signalBase] = 1;
        for (int k = 0; k < G; ++k) if (isroot[k]) starts.push_back(k);
        for (int k = 0; k < G; ++k) starts.push_back(k);
        for (int s : starts) if (!vis[s]) {
            vis[s] = 1; st.push_back({s,0});
            while (!st.empty()) {
                int k = st.back().first, i = st.back().second;
                int in[3] = {c.in0[k],c.in1[k],c.in2[k]};
                int ni = c.type[k] == 6 ? 1 : (c.type[k] == 7 ? 3 : 2);
                if (i < ni) {
                    int x = in[i++]; st.back().second = i;
                    if (x >= signalBase) { int q = x-signalBase; if (!vis[q]) { vis[q]=1; st.push_back({q,0}); } }
                } else { order.push_back(k); st.pop_back(); }
            }
        }
    } else if (lifo) {
        while (!ready.empty()) {
            int k = ready.back(); ready.pop_back(); order.push_back(k);
            for (int q = off[k]; q < off[k+1]; ++q) {
                int j = adj[q];
                if (--indeg[j] == 0) ready.push_back(j);
            }
        }
    } else {
        for (size_t rh = 0; rh < ready.size(); ++rh) {
            int k = ready[rh]; order.push_back(k);
            for (int q = off[k]; q < off[k+1]; ++q) {
                int j = adj[q];
                if (--indeg[j] == 0) ready.push_back(j);
            }
        }
    }

    // Last-use based slot allocation keeps the working set small.
    std::vector<int> lastUse(G, -1);
    for (int p = 0; p < G; ++p) {
        int k = order[p]; lastUse[k] = p;
        int x = c.in0[k], y = c.in1[k], z = c.in2[k];
        if (x >= signalBase) { int q = x - signalBase; if (lastUse[q] < p) lastUse[q] = p; }
        if (c.type[k] != 6 && y >= signalBase && y != x) { int q = y - signalBase; if (lastUse[q] < p) lastUse[q] = p; }
        if (c.type[k] == 7 && z >= signalBase && z != x && z != y) { int q = z - signalBase; if (lastUse[q] < p) lastUse[q] = p; }
    }
    for (int s : c.d) if (s >= signalBase) lastUse[s-signalBase] = G - 1;
    for (int s : c.out) if (s >= signalBase) lastUse[s-signalBase] = G - 1;
    std::vector<int> count(G + 1, 0);
    for (int k = 0; k < G; ++k) ++count[lastUse[k]];
    {
        int sum = 0;
        for (int i = 0; i <= G; ++i) { int f = count[i]; count[i] = sum; sum += f; }
    }
    std::vector<int> release(G);
    {
        std::vector<int> cur = count;
        for (int k = 0; k < G; ++k) release[cur[lastUse[k]]++] = k;
    }
    std::vector<int> gateSlot(G);
    std::vector<uint32_t> freeSlots; freeSlots.reserve(G);
    const int ffBase = 2 + c.I;
    const int gateBase = ffBase + c.F;
    uint32_t nextSlot = gateBase;
    for (int p = 0; p < G; ++p) {
        int k = order[p];
        uint32_t s;
        if (freeSlots.empty()) s = nextSlot++;
        else { s = freeSlots.back(); freeSlots.pop_back(); }
        gateSlot[k] = (int)s;
        int re = count[p+1];
        for (int q = count[p]; q < re; ++q) freeSlots.push_back((uint32_t)gateSlot[release[q]]);
    }

    Program prog;
    makeProgram(c, order, lastUse, gateSlot, 0, prog);
    JitCode jit = buildJitFast(c, prog);
    std::vector<Ins> fallback;
    if (!jit.mem) fallback = buildIns(c, prog, (int)nextSlot);
    std::vector<uint64_t> hashes((size_t)c.T * c.O);
    for (int t = 0; t < c.T; ++t) for (int j = 0; j < c.O; ++j) hashes[(size_t)t*c.O+j] = mix64((uint64_t)t*c.O+j);

    bool inplace = true;
    for (uint32_t s : prog.dslot)
        if (s >= (uint32_t)ffBase && s < (uint32_t)(ffBase + c.F)) { inplace = false; break; }
    const int chunks = (c.M + 255) / 256;
    int nt = std::min(8, std::max(1, chunks));
    #pragma omp parallel for schedule(static) num_threads(nt)
    for (int chunk = 0; chunk < chunks; ++chunk) {
        const int m0 = chunk * 256;
        const int valid = std::min(256, c.M - m0);
        uint64_t state[256];
        for (int k = 0; k < 256; ++k) state[k] = mix64(c.seed ^ (uint64_t)(m0+k));
        Vec pi[64];

        std::vector<Vec> vals[2];
        const __m256i zero = _mm256_setzero_si256();
        const int nbuf = inplace ? 1 : 2;
        for (int b = 0; b < nbuf; ++b) {
            vals[b].resize(nextSlot);
            for (int i = 0; i < ffBase + c.F; ++i) vals[b][i].x = zero;
            vals[b][1].x = _mm256_set1_epi64x(-1);
        }
        __m256i H[64];
        for (int q = 0; q < 64; ++q) H[q] = zero;
        int bank = 0;
        for (int t = 0; t < c.T; ++t) {
            uint64_t y[4][64];
            for (int g = 0; g < 4; ++g) {
                uint64_t a[64];
                for (int k = 0; k < 64; ++k) a[k] = nextRand(state[g*64+k]);
                transpose64(a);
                for (int i = 0; i < 64; ++i) y[g][i] = a[i];
            }
            for (int i = 0; i < 64; ++i)
                pi[i].x = _mm256_set_epi64x((long long)y[3][i], (long long)y[2][i], (long long)y[1][i], (long long)y[0][i]);
            Vec *val = vals[bank].data();
            for (int i = 0; i < c.I; ++i) val[2+i].x = pi[i].x;
            const Program &p = prog;
            if (jit.mem) reinterpret_cast<void(*)(Vec*)>(jit.mem)(val);
            else executeIns(fallback, val);
            for (int j = 0; j < c.O; ++j) {
                __m256i bits = val[p.oslot[j]].x;
                uint64_t lanes[4];
                _mm256_storeu_si256((__m256i*)lanes, bits);
                __m256i hv = _mm256_set1_epi64x((long long)hashes[(size_t)t*c.O+j]);
                int hb = 0;
                for (int l = 0; l < 4; ++l) {
                    uint64_t x = lanes[l];
                    for (int q = 0; q < 8; ++q) {
                        const Mask2 &m = masks[x & 255]; x >>= 8;
                        H[hb] = _mm256_xor_si256(H[hb], _mm256_and_si256(m.lo, hv));
                        H[hb+1] = _mm256_xor_si256(H[hb+1], _mm256_and_si256(m.hi, hv));
                        hb += 2;
                    }
                }
            }
            if (t + 1 < c.T) {
                if (inplace) {
                    for (int f = 0; f < c.F; ++f) val[ffBase+f].x = val[p.dslot[f]].x;
                } else {
                    Vec *next = vals[1-bank].data();
                    for (int f = 0; f < c.F; ++f) next[ffBase+f].x = val[p.dslot[f]].x;
                    bank ^= 1;
                }
            }
        }
        uint64_t tmp[256];
        for (int q = 0; q < 64; ++q) _mm256_storeu_si256((__m256i*)(tmp+q*4), H[q]);
        for (int k = 0; k < valid; ++k) result[m0+k] = tmp[k];
    }
    if (jit.mem) VirtualFree(jit.mem, 0, MEM_RELEASE);
    return result;
}
