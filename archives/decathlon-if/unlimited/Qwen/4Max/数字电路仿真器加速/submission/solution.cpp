#include <cstdint>
#include <vector>
#include <array>
#include <cstring>
#include <cstdlib>
#include <algorithm>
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

static inline uint64_t sm_next(uint64_t* s) {
    uint64_t z = (*s += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}
static inline uint64_t mix64(uint64_t x) { return sm_next(&x); }

int g_R = 0;      // 0 = auto
int g_NT = 0;     // 0 = auto
int64_t g_thresh = 3000000;

// ---------------- scalar fallback (small circuits) ----------------
static std::vector<uint64_t> simScalar(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    const int gbase = I + F + 2, NS = gbase + G;
    std::vector<int> indeg(G, 0), cnt(G + 1, 0);
    for (int k = 0; k < G; k++) {
        int s[3] = {c.in0[k], c.in1[k], c.in2[k]};
        int n = c.type[k] == 6 ? 1 : (c.type[k] == 7 ? 3 : 2);
        for (int i = 0; i < n; i++) if (s[i] >= gbase) { indeg[k]++; cnt[s[i] - gbase + 1]++; }
    }
    for (int k = 0; k < G; k++) cnt[k + 1] += cnt[k];
    std::vector<int> off = cnt, lst(cnt[G]), cur = cnt;
    for (int k = 0; k < G; k++) {
        int s[3] = {c.in0[k], c.in1[k], c.in2[k]};
        int n = c.type[k] == 6 ? 1 : (c.type[k] == 7 ? 3 : 2);
        for (int i = 0; i < n; i++) if (s[i] >= gbase) lst[cur[s[i] - gbase]++] = k;
    }
    std::vector<int> id = indeg, q; q.reserve(G);
    for (int k = 0; k < G; k++) if (!id[k]) q.push_back(k);
    for (size_t h = 0; h < q.size(); h++) {
        int k = q[h];
        for (int e = off[k]; e < off[k + 1]; e++) { int nk = lst[e]; if (--id[nk] == 0) q.push_back(nk); }
    }
    std::vector<uint8_t> val(NS), fn(F);
    val[0] = 0; val[1] = 1;
    std::vector<uint64_t> H(M, 0);
    for (int m = 0; m < M; m++) {
        uint64_t st = mix64(c.seed ^ (uint64_t)m);
        std::fill(val.begin() + I + 2, val.begin() + I + 2 + F, 0);
        uint64_t h = 0;
        for (int t = 0; t < T; t++) {
            uint64_t r = sm_next(&st);
            for (int i = 0; i < I; i++) val[2 + i] = (uint8_t)((r >> i) & 1);
            for (int k : q) {
                int g = gbase + k;
                uint8_t x = val[c.in0[k]], y = val[c.in1[k]], z;
                switch (c.type[k]) {
                    case 0: z = x & y; break;
                    case 1: z = x | y; break;
                    case 2: z = x ^ y; break;
                    case 3: z = (uint8_t)!(x & y); break;
                    case 4: z = (uint8_t)!(x | y); break;
                    case 5: z = (uint8_t)!(x ^ y); break;
                    case 6: z = (uint8_t)!x; break;
                    default: { uint8_t w = val[c.in2[k]]; z = x ? w : y; break; }
                }
                val[g] = z;
            }
            for (int j = 0; j < O; j++) if (val[c.out[j]]) h ^= mix64((uint64_t)t * O + j);
            for (int f = 0; f < F; f++) fn[f] = val[c.d[f]];
            for (int f = 0; f < F; f++) val[I + 2 + f] = fn[f];
        }
        H[m] = h;
    }
    return H;
}

// ---------------- x86-64 AVX2 emitter ----------------
namespace jit {
static uint8_t* EP;
static inline void b(uint8_t x) { *EP++ = x; }
static inline void d32(uint32_t x) { memcpy(EP, &x, 4); EP += 4; }
static inline void vex(int dst, int vvv, int rm) {
    int R = (dst >> 3) & 1, B = (rm >> 3) & 1;
    if (!R && !B) { b(0xC5); b((uint8_t)(0x80 | ((~vvv & 15) << 3) | 0x05)); }
    else { b(0xC4); b((uint8_t)(((~R & 1) << 7) | 0x40 | ((~B & 1) << 5) | 1)); b((uint8_t)(((~vvv & 15) << 3) | 0x05)); }
}
static inline void rr(uint8_t op, int dst, int a, int bb) { vex(dst, a, bb); b(op); b((uint8_t)(0xC0 | ((dst & 7) << 3) | (bb & 7))); }
static inline void rm(uint8_t op, int dst, int a, int32_t disp) {
    vex(dst, a, 3); b(op);
    if (disp >= 0 && disp <= 127) { b((uint8_t)(0x40 | ((dst & 7) << 3) | 3)); b((uint8_t)disp); }
    else { b((uint8_t)(0x80 | ((dst & 7) << 3) | 3)); d32((uint32_t)disp); }
}
static inline void ld(int dst, int32_t off) { rm(0x6F, dst, 0, off); }
static inline void st(int src, int32_t off) { rm(0x7F, src, 0, off); }
static const uint8_t OPAND = 0xDB, OPOR = 0xEB, OPXOR = 0xEF, OPANDN = 0xDF;
static inline void binop(uint8_t op, int dst, int a, int bb) {
    if (a >= 0 && bb >= 0) rr(op, dst, a, bb);
    else if (a >= 0) rm(op, dst, a, -1 - bb);
    else if (bb >= 0) { ld(14, -1 - a); rr(op, dst, 14, bb); }
    else { ld(14, -1 - a); rm(op, dst, 14, -1 - bb); }
}
}

static inline void transpose64(uint64_t A[64]) {
    static const uint64_t masks[6] = {
        0x00000000FFFFFFFFULL, 0x0000FFFF0000FFFFULL, 0x00FF00FF00FF00FFULL,
        0x0F0F0F0F0F0F0F0FULL, 0x3333333333333333ULL, 0x5555555555555555ULL};
    int j = 32;
    for (int s = 0; s < 6; s++, j >>= 1) {
        uint64_t m = masks[s];
        int k = 0;
        do {
            uint64_t t = ((A[k] >> j) ^ A[k + j]) & m;
            A[k] ^= t << j;
            A[k + j] ^= t;
            k = (k + j + 1) & ~j;
        } while (k < 64);
    }
}

std::vector<uint64_t> simulate(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    const int gbase = I + F + 2;
    if (G == 0 || I > 64 || (int64_t)G * T * M < g_thresh) {
        std::vector<uint64_t> r = simScalar(c);
        #pragma omp parallel for schedule(static) num_threads(16)
        for (int i = 0; i < 64; i++) { volatile int x = i; (void)x; }
        return r;
    }

    // ---- distinct gate inputs ----
    std::vector<std::array<int, 3>> gin(G);
    for (int k = 0; k < G; k++) {
        int s[3] = {c.in0[k], c.in1[k], c.in2[k]};
        int n = c.type[k] == 6 ? 1 : (c.type[k] == 7 ? 3 : 2);
        int ct = 0;
        for (int i = 0; i < n; i++) {
            if (s[i] >= gbase) {
                int j = s[i] - gbase; bool dup = false;
                for (int q = 0; q < ct; q++) if (gin[k][q] == j) dup = true;
                if (!dup) gin[k][ct++] = j;
            }
        }
        for (int i = ct; i < 3; i++) gin[k][i] = -1;
    }

    // ---- DFS post-order from sinks ----
    std::vector<int> order; order.reserve(G);
    {
        std::vector<char> color(G, 0);
        std::vector<int> roots; roots.reserve(F + O);
        for (int f = 0; f < F; f++) if (c.d[f] >= gbase) roots.push_back(c.d[f] - gbase);
        for (int j = 0; j < O; j++) if (c.out[j] >= gbase) roots.push_back(c.out[j] - gbase);
        std::sort(roots.begin(), roots.end());
        roots.erase(std::unique(roots.begin(), roots.end()), roots.end());
        std::vector<std::pair<int, int>> stk; stk.reserve(G + 1);
        for (int r : roots) {
            if (color[r]) continue;
            color[r] = 1; stk.push_back({r, 0});
            while (!stk.empty()) {
                auto& top = stk.back();
                int k = top.first;
                int nx = -1;
                while (top.second < 3) { int j = gin[k][top.second++]; if (j >= 0) { nx = j; break; } }
                if (nx >= 0) { if (!color[nx]) { color[nx] = 1; stk.push_back({nx, 0}); } }
                else { order.push_back(k); stk.pop_back(); }
            }
        }
    }
    const int NO = (int)order.size();
    if (NO == 0) {
        Circuit z = c; z.G = 0; z.type.clear(); z.in0.clear(); z.in1.clear(); z.in2.clear();
        return simScalar(z);
    }

    // ---- algebraic resolution: constants, aliases, polarity ----
    std::vector<int> cval(G, -1), rep(G, -1), pol(G, 0);
    std::vector<int> eIdx; eIdx.reserve(NO);
    std::vector<uint8_t> eT; eT.reserve(NO);
    std::vector<int> eA, eB, eS, eIA, eIB, eIS, ePol;
    eA.reserve(NO); eB.reserve(NO); eS.reserve(NO);
    eIA.reserve(NO); eIB.reserve(NO); eIS.reserve(NO); ePol.reserve(NO);
    std::vector<int> npos(G, -1);
    auto resolve = [&](int s, int& base, int& inv, int& cv) {
        if (s < 2) { cv = s; base = s; inv = 0; return; }
        if (s < gbase) { cv = -1; base = s; inv = 0; return; }
        int j = s - gbase;
        if (cval[j] >= 0) { cv = cval[j]; base = cv; inv = 0; return; }
        cv = -1; base = rep[j]; inv = pol[j];
    };
    for (int p = 0; p < NO; p++) {
        int k = order[p];
        int t = c.type[k];
        int ba, ia, ca, bb, ib, cb, bs, is, cs;
        resolve(c.in0[k], ba, ia, ca);
        if (t == 6) {
            if (ca >= 0) cval[k] = ca ^ 1;
            else { rep[k] = ba; pol[k] = ia ^ 1; }
            continue;
        }
        resolve(c.in1[k], bb, ib, cb);
        if (t == 7) {
            resolve(c.in2[k], bs, is, cs);
            // in0 = select, in1 = a, in2 = b  -> remap: sel=(ba,ia,ca), a=(bb,ib,cb), b=(bs,is,cs)
            int sa = ba, si = ia, sc = ca;
            int aa = bb, ai = ib, ac = cb;
            int ab = bs, bi = is, bc = cs;
            if (sc >= 0) {
                if (sc == 0) { if (ac >= 0) cval[k] = ac; else { rep[k] = aa; pol[k] = ai; } }
                else { if (bc >= 0) cval[k] = bc; else { rep[k] = ab; pol[k] = bi; } }
                continue;
            }
            if (ac >= 0 && bc >= 0) {
                if (ac == bc) cval[k] = ac;
                else { rep[k] = sa; pol[k] = si ^ ac; }
                continue;
            }
            if (ac < 0 && bc < 0 && aa == ab && ai == bi) { rep[k] = aa; pol[k] = ai; continue; }
            if (si) { std::swap(aa, ab); std::swap(ai, bi); }
            npos[k] = (int)eIdx.size(); eIdx.push_back(k);
            eT.push_back(7); eS.push_back(sa); eIS.push_back(0);
            eA.push_back(aa); eIA.push_back(ai); eB.push_back(ab); eIB.push_back(bi);
            ePol.push_back(ai);
            rep[k] = gbase + k; pol[k] = ai;
            continue;
        }
        int tt = t % 3, oi = (t >= 3) ? 1 : 0;
        if (ca >= 0 && cb >= 0) {
            int v = tt == 0 ? (ca & cb) : tt == 1 ? (ca | cb) : (ca ^ cb);
            cval[k] = v ^ oi; continue;
        }
        if (ca >= 0) {
            if (tt == 0 && ca == 0) { cval[k] = oi; continue; }
            if (tt == 1 && ca == 1) { cval[k] = 1 ^ oi; continue; }
            rep[k] = bb; pol[k] = ib ^ (tt == 2 ? ca : 0) ^ oi; continue;
        }
        if (cb >= 0) {
            if (tt == 0 && cb == 0) { cval[k] = oi; continue; }
            if (tt == 1 && cb == 1) { cval[k] = 1 ^ oi; continue; }
            rep[k] = ba; pol[k] = ia ^ (tt == 2 ? cb : 0) ^ oi; continue;
        }
        if (ba == bb) {
            if (tt == 2) { cval[k] = (ia ^ ib) ^ oi; continue; }
            if (ia == ib) { rep[k] = ba; pol[k] = ia ^ oi; continue; }
            cval[k] = (tt == 0 ? 0 : 1) ^ oi; continue;
        }
        npos[k] = (int)eIdx.size(); eIdx.push_back(k);
        int op, po = oi;
        if (tt == 0) {
            if (ia && ib) { op = 1; po ^= 1; }
            else if (ia) { op = 3; }
            else if (ib) { op = 3; std::swap(ba, bb); }
            else op = 0;
        } else if (tt == 1) {
            if (ia && ib) { op = 0; po ^= 1; }
            else if (ia) { op = 3; std::swap(ba, bb); po ^= 1; }
            else if (ib) { op = 3; po ^= 1; }
            else op = 1;
        } else { op = 2; po ^= ia ^ ib; }
        eT.push_back((uint8_t)op); eA.push_back(ba); eIA.push_back(0);
        eB.push_back(bb); eIB.push_back(0); eS.push_back(-1); eIS.push_back(0);
        ePol.push_back(po);
        rep[k] = gbase + k; pol[k] = po;
    }
    const int NG = (int)eIdx.size();
    if (NG == 0) return simScalar(c);

    // ---- liveness on the reduced DAG ----
    constexpr int K = 14;
    std::vector<int> last(NG, -1), lastNear(NG, -1);
    for (int p = 0; p < NG; p++) {
        int ops[3] = {eA[p], eB[p], eS[p]};
        for (int i = 0; i < 3; i++) {
            int s = ops[i]; if (s < gbase) continue;
            int q = npos[s - gbase]; if (q < 0) continue;
            last[q] = p;
        }
    }
    int R = g_R;
    if (R == 0) {
        long far4 = 0;
        for (int q = 0; q < NG; q++) if (last[q] >= q + 4096) far4++;
        R = (far4 * 100 > (long)NG * 15) ? 8192 : 4096;
    }
    if (R > NG) R = std::max(16, NG);
    for (int p = 0; p < NG; p++) {
        int ops[3] = {eA[p], eB[p], eS[p]};
        for (int i = 0; i < 3; i++) {
            int s = ops[i]; if (s < gbase) continue;
            int q = npos[s - gbase]; if (q < 0) continue;
            if (p - q < R) lastNear[q] = p;
        }
    }
    int nfar = 0;
    std::vector<int> farSlot(NG, -1);
    std::vector<char> needRing(NG, 0);
    for (int q = 0; q < NG; q++) {
        if (last[q] >= q + R) farSlot[q] = nfar++;
        if (lastNear[q] >= q + K) needRing[q] = 1;
    }

    // ---- buffer layout (32-byte units) ----
    int64_t u = 0;
    int32_t ringOff = 0; u += R;
    int32_t farOff = (int32_t)(u * 32); u += nfar;
    int32_t constOff = (int32_t)(u * 32); u += 2;
    int32_t piOff = (int32_t)(u * 32); u += I;
    int32_t ffOff = (int32_t)(u * 32); u += F;
    int32_t fnOff = (int32_t)(u * 32); u += F;
    int32_t outOff = (int32_t)(u * 32); u += O;
    const size_t bufBytes = (size_t)u * 32;

    auto sigOff = [&](int s) -> int32_t {
        if (s < 2) return constOff + s * 32;
        if (s < I + 2) return piOff + (s - 2) * 32;
        return ffOff + (s - I - 2) * 32;
    };
    // FF / output links (resolved)
    std::vector<int> ffHead(NG, -1), ffNext(F, -1), ffInv(F, 0);
    std::vector<std::pair<int, int32_t>> ffCopy;
    for (int f = 0; f < F; f++) {
        int base, inv, cv; resolve(c.d[f], base, inv, cv);
        if (cv >= 0) { ffCopy.push_back({f, constOff + cv * 32}); continue; }
        if (base < gbase) { ffCopy.push_back({f, sigOff(base)}); ffInv[f] = inv; continue; }
        int q = npos[base - gbase];
        ffNext[f] = ffHead[q]; ffHead[q] = f; ffInv[f] = inv;
    }
    std::vector<int> outHead(NG, -1), outNext(O, -1), outInv(O, 0);
    std::vector<std::pair<int, int32_t>> outCopy;
    for (int j = 0; j < O; j++) {
        int base, inv, cv; resolve(c.out[j], base, inv, cv);
        if (cv >= 0) { outCopy.push_back({j, constOff + cv * 32}); continue; }
        if (base < gbase) { outCopy.push_back({j, sigOff(base)}); outInv[j] = inv; continue; }
        int q = npos[base - gbase];
        outNext[j] = outHead[q]; outHead[q] = j; outInv[j] = inv;
    }

    // ---- emit ----
    size_t codeCap = (size_t)NG * 56 + 4096;
    uint8_t* codeMem = (uint8_t*)VirtualAlloc(nullptr, codeCap, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
    if (!codeMem) return simScalar(c);
    jit::EP = codeMem;
    jit::b(0x53); jit::b(0x48); jit::b(0x89); jit::b(0xCB);
    jit::rr(0x76, 15, 15, 15);
    auto opnd = [&](int sig, int p) -> int {
        if (sig < gbase) return -1 - (int)sigOff(sig);
        int q = npos[sig - gbase];
        int d = p - q;
        if (d < K) return q % K;
        if (d < R) return -1 - (ringOff + (q % R) * 32);
        return -1 - (farOff + farSlot[q] * 32);
    };
    for (int p = 0; p < NG; p++) {
        int dst = p % K;
        int t = eT[p];
        if (t == 7) {
            int ia = eIA[p], ib = eIB[p];
            int ar = opnd(eA[p], p), br = opnd(eB[p], p), sr = opnd(eS[p], p);
            if (ar < 0) { jit::ld(14, -1 - ar); ar = 14; }
            jit::binop(jit::OPXOR, dst, ar, br);
            jit::binop(ia == ib ? jit::OPAND : jit::OPANDN, dst, dst, sr);
            jit::rr(jit::OPXOR, dst, dst, ar);
        } else {
            uint8_t op = t == 0 ? jit::OPAND : t == 1 ? jit::OPOR : t == 2 ? jit::OPXOR : jit::OPANDN;
            int ar = opnd(eA[p], p), br = opnd(eB[p], p);
            jit::binop(op, dst, ar, br);
        }
        if (needRing[p]) jit::st(dst, ringOff + (p % R) * 32);
        if (farSlot[p] >= 0) jit::st(dst, farOff + farSlot[p] * 32);
        for (int f = ffHead[p]; f >= 0; f = ffNext[f]) {
            if (ffInv[f]) { jit::rr(jit::OPXOR, 14, dst, 15); jit::st(14, fnOff + f * 32); }
            else jit::st(dst, fnOff + f * 32);
        }
        for (int j = outHead[p]; j >= 0; j = outNext[j]) {
            if (outInv[j]) { jit::rr(jit::OPXOR, 14, dst, 15); jit::st(14, outOff + j * 32); }
            else jit::st(dst, outOff + j * 32);
        }
    }
    jit::b(0xC5); jit::b(0xF8); jit::b(0x77);
    jit::b(0x5B); jit::b(0xC3);
    typedef void (*Fn)(char*);
    Fn fn = (Fn)codeMem;

    std::vector<uint64_t> mixv((size_t)T * O);
    for (int t = 0; t < T; t++)
        for (int j = 0; j < O; j++) mixv[(size_t)t * O + j] = mix64((uint64_t)t * O + j);

    const int NSUP = (M + 255) / 256;
    int NT = NSUP;
    { int mx = omp_get_max_threads(); if (NT > mx) NT = mx; if (NT > 8) NT = 8; if (NT < 1) NT = 1; }
    if (g_NT > 0) NT = std::min(NT, g_NT);

    std::vector<char*> bufs(NSUP, nullptr);
    for (int s = 0; s < NSUP; s++) {
        bufs[s] = (char*)VirtualAlloc(nullptr, bufBytes, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
        if (!bufs[s]) { for (int q = 0; q < s; q++) VirtualFree(bufs[q], 0, MEM_RELEASE); VirtualFree(codeMem, 0, MEM_RELEASE); return simScalar(c); }
    }
    std::vector<uint64_t> H(M, 0);

    #pragma omp parallel for schedule(static) num_threads(NT)
    for (int sg = 0; sg < NSUP; sg++) {
        char* buf = bufs[sg];
        std::memset(buf, 0, bufBytes);
        std::memset(buf + constOff + 32, 0xFF, 32);
        int m0 = sg * 256;
        int cnt = std::min(256, M - m0);
        uint64_t st[256];
        for (int m = 0; m < 256; m++) st[m] = (m < cnt) ? mix64(c.seed ^ (uint64_t)(m0 + m)) : 0;
        __m256i Hp[64];
        for (int k = 0; k < 64; k++) Hp[k] = _mm256_setzero_si256();
        uint64_t* pi = (uint64_t*)(buf + piOff);
        uint64_t* ffs = (uint64_t*)(buf + ffOff);
        uint64_t* ffn = (uint64_t*)(buf + fnOff);
        const __m256i* outp = (const __m256i*)(buf + outOff);
        const __m256i ONES = _mm256_set1_epi64x(-1);
        for (int t = 0; t < T; t++) {
            uint64_t r[256];
            for (int m = 0; m < 256; m++) r[m] = sm_next(&st[m]);
            for (int w = 0; w < 4; w++) {
                uint64_t A[64];
                for (int i = 0; i < 64; i++) A[i] = r[w * 64 + i];
                transpose64(A);
                for (int i = 0; i < I; i++) pi[(size_t)i * 4 + w] = A[i];
            }
            fn(buf);
            for (auto& pr : ffCopy) {
                __m256i v = _mm256_load_si256((const __m256i*)(buf + pr.second));
                if (ffInv[pr.first]) v = _mm256_xor_si256(v, ONES);
                _mm256_storeu_si256((__m256i*)((char*)ffn + (size_t)pr.first * 32), v);
            }
            for (auto& pr : outCopy) {
                __m256i v = _mm256_load_si256((const __m256i*)(buf + pr.second));
                if (outInv[pr.first]) v = _mm256_xor_si256(v, ONES);
                _mm256_store_si256((__m256i*)((char*)buf + outOff + (size_t)pr.first * 32), v);
            }
            const uint64_t* mv = &mixv[(size_t)t * O];
            for (int j = 0; j < O; j++) {
                __m256i v = _mm256_load_si256(outp + j);
                uint64_t cc = mv[j];
                while (cc) {
                    int k = __builtin_ctzll(cc);
                    Hp[k] = _mm256_xor_si256(Hp[k], v);
                    cc &= cc - 1;
                }
            }
            std::memcpy(ffs, ffn, (size_t)F * 32);
        }
        const uint64_t* hp = (const uint64_t*)Hp;
        for (int m = 0; m < cnt; m++) {
            uint64_t h = 0;
            int w = m >> 6, bit = m & 63;
            for (int k = 0; k < 64; k++) h |= ((hp[k * 4 + w] >> bit) & 1ULL) << k;
            H[m0 + m] = h;
        }
    }
    for (int s = 0; s < NSUP; s++) VirtualFree(bufs[s], 0, MEM_RELEASE);
    VirtualFree(codeMem, 0, MEM_RELEASE);
    return H;
}
