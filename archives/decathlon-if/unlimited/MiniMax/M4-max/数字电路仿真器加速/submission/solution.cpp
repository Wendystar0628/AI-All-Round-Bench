#include <immintrin.h>
#include <omp.h>
#include <vector>
#include <cstdint>
#include <cstring>
#include <algorithm>
#include <climits>
#include <queue>
#include <cstdlib>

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

static void transpose64(uint64_t A[64]) {
    static const uint64_t masks[6] = {0xAAAAAAAAAAAAAAAAULL, 0xCCCCCCCCCCCCCCCCULL, 0xF0F0F0F0F0F0F0F0ULL,
                                      0xFF00FF00FF00FF00ULL, 0xFFFF0000FFFF0000ULL, 0xFFFFFFFF00000000ULL};
    for (int m = 0; m < 6; m++) {
        int s = 1 << m;
        for (int t = 0; t < 64; t += 2 * s)
            for (int i = t; i < t + s; i++) {
                int j = i + s;
                uint64_t x = (A[i] ^ (A[j] << s)) & masks[m];
                A[i] ^= x;
                A[j] ^= (x >> s);
            }
    }
}

struct Prog {
    int nSlots = 0;
    std::vector<int> rtype, rstart, rcnt;
    std::vector<uint32_t> tape32;
    std::vector<uint16_t> tape16;
    std::vector<uint8_t> ut;
    bool use16 = false;
    int F = 0, O = 0, I = 0;
    std::vector<int> piSlot, outSlot, preSrc, preDst;
};

static const int RUNCOPY = 8, RUNMIX = 9;

// tape entry: 4 fields. Gate runs: (a,b,o,-) for 2-input, (a,o,-,-) for NOT,
// (s,a,b,o) for MUX, (m,x,q,o) for MIX. COPY: (srcSlot, f, -, -)
template <class OFF, size_t SC, int NC>
static void execRuns(const Prog& P, const OFF* tp, const uint8_t* ut, char* const* Wc, char* const* FNc) {
    auto A = [](char* b, OFF v) { return b + (size_t)v * SC; };
    const __m256i ones = _mm256_set1_epi64x(-1LL);
    OFF k2t[8], ct[8];
    for (int g = 0; g < 8; g++) {
        k2t[g] = (OFF)((g == 2 || g == 5) ? 1 : 0) * (OFF)(32 / SC);
        ct[g] = (OFF)((g == 3 || g == 4 || g == 5) ? 1 : 0) * (OFF)(32 / SC);
    }
    size_t n = P.rtype.size();
    for (size_t r = 0; r < n; r++) {
        int ty = P.rtype[r], cnt = P.rcnt[r];
        const OFF* t = tp + (size_t)P.rstart[r] * 4;
        switch (ty) {
        case 0: case 3: case 1: case 4: case 2: case 5: {
            #pragma GCC unroll 4
            for (int i = 0; i < cnt; i++) {
                const OFF* e = t + 4 * i;
                __m256i x[NC], y[NC];
                for (int c = 0; c < NC; c++) {
                    x[c] = _mm256_load_si256((const __m256i*)A(Wc[c], e[0]));
                    y[c] = _mm256_load_si256((const __m256i*)A(Wc[c], e[1]));
                }
                if (ty == 0 || ty == 3) { for (int c = 0; c < NC; c++) x[c] = _mm256_and_si256(x[c], y[c]); }
                else if (ty == 1 || ty == 4) { for (int c = 0; c < NC; c++) x[c] = _mm256_or_si256(x[c], y[c]); }
                else { for (int c = 0; c < NC; c++) x[c] = _mm256_xor_si256(x[c], y[c]); }
                if (ty >= 3) { for (int c = 0; c < NC; c++) x[c] = _mm256_xor_si256(x[c], ones); }
                for (int c = 0; c < NC; c++) _mm256_store_si256((__m256i*)A(Wc[c], e[2]), x[c]);
            }
            break; }
        case 6:
            #pragma GCC unroll 4
            for (int i = 0; i < cnt; i++) {
                const OFF* e = t + 4 * i;
                for (int c = 0; c < NC; c++) {
                    __m256i x0 = _mm256_xor_si256(_mm256_load_si256((const __m256i*)A(Wc[c], e[0])), ones);
                    _mm256_store_si256((__m256i*)A(Wc[c], e[1]), x0);
                }
            }
            break;
        case 7:
            #pragma GCC unroll 4
            for (int i = 0; i < cnt; i++) {
                const OFF* e = t + 4 * i;
                for (int c = 0; c < NC; c++) {
                    __m256i s0 = _mm256_load_si256((const __m256i*)A(Wc[c], e[0]));
                    __m256i a0 = _mm256_load_si256((const __m256i*)A(Wc[c], e[1]));
                    __m256i b0 = _mm256_load_si256((const __m256i*)A(Wc[c], e[2]));
                    _mm256_store_si256((__m256i*)A(Wc[c], e[3]), _mm256_or_si256(_mm256_and_si256(s0, b0), _mm256_andnot_si256(s0, a0)));
                }
            }
            break;
        case RUNCOPY:
            #pragma GCC unroll 4
            for (int i = 0; i < cnt; i++) {
                const OFF* e = t + 4 * i;
                for (int c = 0; c < NC; c++)
                    _mm256_store_si256((__m256i*)A(FNc[c], e[1]), _mm256_load_si256((const __m256i*)A(Wc[c], e[0])));
            }
            break;
        case RUNMIX: {
            const uint8_t* u = ut + P.rstart[r];
            #pragma GCC unroll 4
            #pragma GCC unroll 4
            for (int i = 0; i < cnt; i++) {
                const OFF* e = t + 4 * i;
                int g = u[i];
                OFF k2 = k2t[g], cc = ct[g];
                for (int c = 0; c < NC; c++) {
                    __m256i m0 = _mm256_load_si256((const __m256i*)A(Wc[c], e[0]));
                    __m256i x0 = _mm256_load_si256((const __m256i*)A(Wc[c], e[1]));
                    __m256i q0 = _mm256_xor_si256(_mm256_load_si256((const __m256i*)A(Wc[c], e[2])),
                                                  _mm256_load_si256((const __m256i*)A(Wc[c], k2)));
                    x0 = _mm256_or_si256(_mm256_and_si256(m0, q0), _mm256_andnot_si256(m0, x0));
                    x0 = _mm256_xor_si256(x0, _mm256_load_si256((const __m256i*)A(Wc[c], cc)));
                    _mm256_store_si256((__m256i*)A(Wc[c], e[3]), x0);
                }
            }
            break; }
        }
    }
}

std::vector<uint64_t> simulate(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    const int N = I + F + G + 2, gbase = I + F + 2;
    Prog P; P.F = F; P.O = O; P.I = I;
    std::vector<int> sigGate(N, -1);
    for (int k = 0; k < G; k++) sigGate[gbase + k] = k;
    std::vector<int> cst(N + 1, 0);
    for (int k = 0; k < G; k++)
        for (int y : {c.in0[k], c.in1[k], c.in2[k]}) if (y >= 0 && sigGate[y] >= 0) cst[y + 1]++;
    for (int i = 0; i < N; i++) cst[i + 1] += cst[i];
    std::vector<int> cl(cst[N]), fill(cst.begin(), cst.end() - 1);
    for (int k = 0; k < G; k++)
        for (int y : {c.in0[k], c.in1[k], c.in2[k]}) if (y >= 0 && sigGate[y] >= 0) cl[fill[y]++] = k;
    std::vector<int> lev(G, 0), topo; topo.reserve(G);
    {
        std::vector<char> vis(G, 0); std::vector<int> stk, it(G, 0);
        for (int s = 0; s < G; s++) {
            if (vis[s]) continue; vis[s] = 1; stk.push_back(s); it[s] = 0;
            while (!stk.empty()) {
                int k = stk.back();
                if (it[k] < 3) {
                    int y = it[k] == 0 ? c.in0[k] : (it[k] == 1 ? c.in1[k] : c.in2[k]); it[k]++;
                    if (y >= 0) { int g = sigGate[y]; if (g >= 0 && !vis[g]) { vis[g] = 1; stk.push_back(g); } }
                } else {
                    int L = 0;
                    for (int y : {c.in0[k], c.in1[k], c.in2[k]})
                        if (y >= 0 && sigGate[y] >= 0) L = std::max(L, lev[sigGate[y]] + 1);
                    lev[k] = L; topo.push_back(k); stk.pop_back();
                }
            }
        }
    }
    std::vector<int> pend(G, 0);
    for (int k = 0; k < G; k++)
        for (int y : {c.in0[k], c.in1[k], c.in2[k]}) if (y >= 0 && sigGate[y] >= 0) pend[k]++;
    typedef std::pair<int,int> PII;
    std::priority_queue<PII, std::vector<PII>, std::greater<PII>> bucket[8];
    std::vector<int> tpos(G, 0);
    for (int i = 0; i < G; i++) tpos[topo[i]] = i;
    int maxLev = 0;
    for (int k = 0; k < G; k++) maxLev = std::max(maxLev, lev[k]);
    std::vector<int> levCnt(maxLev + 2, 0);
    for (int k = 0; k < G; k++) levCnt[lev[k]]++;
    int maxLevSize = 0;
    for (int v : levCnt) maxLevSize = std::max(maxLevSize, v);
    const bool wideLevels = maxLevSize > 20000;
    const int SH = 6;
    auto keyOf = [&](int k) { return wideLevels ? (tpos[k] >> SH) : lev[k]; };
    for (int k : topo) if (pend[k] == 0) bucket[c.type[k]].push(PII(keyOf(k), k));
    std::vector<std::vector<int>> dOfGate(G);
    std::vector<int> dDirect, preF;
    for (int f = 0; f < F; f++) {
        int s = c.d[f];
        if (s >= gbase) dOfGate[sigGate[s]].push_back(f);
        else if (s >= I + 2) preF.push_back(f);
        else dDirect.push_back(f);
    }
    std::vector<int> itemKind, itemIdx;
    std::vector<std::vector<std::pair<int,int>>> batches;
    std::vector<std::pair<int,int>> curBatch;
    auto flushBatch = [&]() {
        if (curBatch.empty()) return;
        itemKind.push_back(1); itemIdx.push_back((int)batches.size());
        batches.push_back(curBatch); curBatch.clear();
    };
    for (int f : dDirect) curBatch.push_back(std::make_pair(-1, f));
    for (int f : preF) curBatch.push_back(std::make_pair(-1, f));
    int cur = -1; size_t done = 0;
    std::vector<int> ins;
    while (done < (size_t)G) {
        int t = -1, best = INT_MAX;
        for (int i = 0; i < 8; i++)
            if (!bucket[i].empty()) {
                int lv = bucket[i].top().first;
                if (lv < best || (lv == best && i == cur)) { best = lv; t = i; }
            }
        if (t < 0) break;
        PII pr = bucket[t].top(); bucket[t].pop();
        int k = pr.second; cur = t;
        itemKind.push_back(0); itemIdx.push_back(k); done++;
        {
            int sg = gbase + k;
            for (int e = cst[sg]; e < cst[sg + 1]; e++) {
                int cc = cl[e];
                if (--pend[cc] == 0) bucket[c.type[cc]].push(PII(keyOf(cc), cc));
            }
        }
        if (!dOfGate[k].empty()) for (int f : dOfGate[k]) curBatch.push_back(std::make_pair(k, f));
        if (itemKind.size() % 2048 == 0) flushBatch();
    }
    flushBatch();
    const int NI = (int)itemKind.size();
    const int INF = INT_MAX;
    std::vector<int> posOfGate(G, -1), lastuse(G, INF);
    for (int p = 0; p < NI; p++) if (itemKind[p] == 0) posOfGate[itemIdx[p]] = p;
    for (int k = 0; k < G; k++) {
        int lu = posOfGate[k];
        int sg = gbase + k;
        for (int e = cst[sg]; e < cst[sg + 1]; e++) lu = std::max(lu, posOfGate[cl[e]]);
        lastuse[k] = lu;
    }
    for (int j = 0; j < O; j++) if (c.out[j] >= gbase) lastuse[sigGate[c.out[j]]] = INF;
    std::vector<int> batchPos(batches.size());
    for (int p = 0; p < NI; p++) if (itemKind[p] == 1) batchPos[itemIdx[p]] = p;
    for (size_t b = 0; b < batches.size(); b++)
        for (size_t q = 0; q < batches[b].size(); q++)
            if (batches[b][q].first >= 0) lastuse[batches[b][q].first] = std::max(lastuse[batches[b][q].first], batchPos[b]);
    std::vector<int> slotOfGate(G, -1);
    std::vector<std::vector<int>> freeAt(NI + 2);
    std::vector<int> freeList; int nextSlot = F + 2 + I;
    for (int p = 0; p < NI; p++) {
        for (size_t q = 0; q < freeAt[p].size(); q++) freeList.push_back(freeAt[p][q]);
        if (itemKind[p] != 0) continue;
        int k = itemIdx[p];
        int s;
        if (freeList.empty()) s = nextSlot++;
        else { s = freeList.back(); freeList.pop_back(); }
        slotOfGate[k] = s;
        if (lastuse[k] < NI) freeAt[lastuse[k] + 1].push_back(s);
    }
    std::vector<int> preSrcSlot, preDstSlot;
    for (int f : preF) { preSrcSlot.push_back(2 + (c.d[f] - I - 2)); preDstSlot.push_back(nextSlot++); }
    P.nSlots = nextSlot;
    P.preSrc = preSrcSlot; P.preDst = preDstSlot;
    auto slotOfSig = [&](int sig) {
        if (sig >= gbase) return slotOfGate[sigGate[sig]];
        if (sig >= I + 2) return 2 + (sig - I - 2);
        if (sig >= 2) return 2 + F + (sig - 2);
        return sig;
    };
    P.piSlot.resize(I); for (int i = 0; i < I; i++) P.piSlot[i] = 2 + F + i;
    P.outSlot.resize(O); for (int j = 0; j < O; j++) P.outSlot[j] = slotOfSig(c.out[j]);
    // ---- runs ----
    std::vector<int> cntOf(NI, 1), startOf(NI);
    for (int p = 0; p < NI; p++) if (itemKind[p] == 1) cntOf[p] = (int)batches[itemIdx[p]].size();
    int tot = 0;
    for (int p = 0; p < NI; p++) { startOf[p] = tot; tot += cntOf[p]; }
    std::vector<char> inMix(NI, 0);
    auto isGate = [&](int p) { return itemKind[p] == 0; };
    auto gtype = [&](int p) { return c.type[itemIdx[p]]; };
    {
        int p = 0;
        while (p < NI) {
            if (!isGate(p)) { P.rstart.push_back(startOf[p]); P.rtype.push_back(RUNCOPY); P.rcnt.push_back(cntOf[p]); p++; continue; }
            int ty = gtype(p), j = p;
            while (j < NI && isGate(j) && gtype(j) == ty) j++;
            if (j - p >= 6) { P.rstart.push_back(startOf[p]); P.rtype.push_back(ty); P.rcnt.push_back(j - p); p = j; }
            else {
                int q = p;
                while (q < NI && isGate(q)) {
                    int t2 = gtype(q), e2 = q;
                    while (e2 < NI && isGate(e2) && gtype(e2) == t2) e2++;
                    if (e2 - q >= 6) break;
                    q = e2;
                }
                for (int z = p; z < q; z++) inMix[z] = 1;
                P.rstart.push_back(startOf[p]); P.rtype.push_back(RUNMIX); P.rcnt.push_back(q - p); p = q;
            }
        }
    }
    // ---- expand items into tape entries ----
    std::vector<uint32_t> nt((size_t)tot * 4, 0);
    std::vector<uint8_t> nu(tot, 0);
    for (int p = 0; p < NI; p++) {
        int st = startOf[p];
        if (itemKind[p] == 0) {
            int k = itemIdx[p]; int ty = c.type[k];
            uint32_t a = slotOfSig(c.in0[k]);
            uint32_t o = slotOfGate[k];
            nu[st] = (uint8_t)ty;
            uint32_t* e = &nt[(size_t)st * 4];
            uint32_t b1 = ty == 6 ? 0 : slotOfSig(c.in1[k]);
            uint32_t b2 = ty == 7 ? slotOfSig(c.in2[k]) : 0;
            if (inMix[p]) {
                if (ty == 7) { e[0] = a; e[1] = b1; e[2] = b2; }
                else if (ty == 6) { e[0] = a; e[1] = 1; e[2] = 0; }
                else if (ty == 0 || ty == 3) { e[0] = a; e[1] = 0; e[2] = b1; }
                else if (ty == 1 || ty == 4) { e[0] = a; e[1] = b1; e[2] = 1; }
                else { e[0] = a; e[1] = b1; e[2] = b1; }
                e[3] = o;
            }
            else if (ty == 7) { e[0] = a; e[1] = b1; e[2] = b2; e[3] = o; }
            else if (ty == 6) { e[0] = a; e[1] = o; }
            else { e[0] = a; e[1] = b1; e[2] = o; }
        } else {
            int b = itemIdx[p]; int i = 0;
            for (size_t q = 0; q < batches[b].size(); q++) {
                int gk = batches[b][q].first, f = batches[b][q].second;
                uint32_t src;
                if (gk >= 0) src = slotOfGate[gk];
                else if (c.d[f] >= I + 2) src = (uint32_t)-1;
                else src = slotOfSig(c.d[f]);
                uint32_t* e = &nt[(size_t)(st + i) * 4];
                e[0] = src; e[1] = (uint32_t)f;
                i++;
            }
        }
    }
    for (size_t i = 0; i < nt.size(); i += 4) {
        if (nt[i] == (uint32_t)-1) {
            int f = (int)nt[i + 1];
            for (size_t j = 0; j < preF.size(); j++) if (preF[j] == f) nt[i] = (uint32_t)preDstSlot[j];
        }
    }
    P.tape32.swap(nt); P.ut.swap(nu);
    if ((size_t)P.nSlots * 4 <= 65535) {
        P.use16 = true; P.tape16.resize(P.tape32.size());
        for (size_t i = 0; i < P.tape32.size(); i++) P.tape16[i] = (uint16_t)(P.tape32[i] * 4);
    } else {
        for (size_t i = 0; i < P.tape32.size(); i++) P.tape32[i] *= 32;
    }
    // ---- run ----
    std::vector<uint64_t> H(M);
    const int CH = 256;
    const int NC = 1;
    int nCh = (M + CH - 1) / CH;
    int nGroups = (nCh + NC - 1) / NC;
    int nth = std::min(nGroups, 16);
    size_t wbytes = ((size_t)P.nSlots * NC * 32 + 63) & ~(size_t)63;
    size_t fbytes = ((size_t)(F ? F : 1) * NC * 32 + 63) & ~(size_t)63;
    #pragma omp parallel for num_threads(nth) schedule(static, 1)
    for (int gr = 0; gr < nGroups; gr++) {
        int m0 = gr * NC * CH;
        char* Wmem = (char*)_aligned_malloc(wbytes, 64);
        char* FNmem = (char*)_aligned_malloc(fbytes, 64);
        char* Wc[NC]; char* FNc[NC];
        for (int c = 0; c < NC; c++) { Wc[c] = Wmem + (size_t)c * P.nSlots * 32; FNc[c] = FNmem + (size_t)c * (F ? F : 1) * 32; }
        memset(Wmem, 0, wbytes); memset(FNmem, 0, fbytes);
        const __m256i ones = _mm256_set1_epi64x(-1LL);
        for (int c = 0; c < NC; c++) {
            _mm256_store_si256((__m256i*)Wc[c], _mm256_setzero_si256());
            _mm256_store_si256((__m256i*)(Wc[c] + 32), ones);
        }
        std::vector<uint64_t> st(NC * CH), acc(NC * CH, 0), hv((size_t)T * (O ? O : 1));
        for (int i = 0; i < NC * CH; i++) st[i] = mix64(c.seed ^ (uint64_t)(m0 + i));
        for (int t = 0; t < T; t++) for (int j = 0; j < O; j++) hv[(size_t)t * O + j] = mix64((uint64_t)(t * O + j));
        std::vector<uint64_t> R(NC * CH);
        for (int t = 0; t < T; t++) {
            for (int i = 0; i < NC * CH; i++) R[i] = sm64(&st[i]);
            for (int c = 0; c < NC; c++)
                for (int g = 0; g < 4; g++) {
                    uint64_t Amat[64];
                    memcpy(Amat, R.data() + c * CH + g * 64, 64 * 8);
                    transpose64(Amat);
                    for (int j = 0; j < 64; j++) ((uint64_t*)(Wc[c] + (size_t)P.piSlot[j] * 32))[g] = Amat[j];
                }
            for (size_t i = 0; i < P.preSrc.size(); i++)
                for (int c = 0; c < NC; c++)
                    _mm256_store_si256((__m256i*)(Wc[c] + (size_t)P.preDst[i] * 32), _mm256_load_si256((const __m256i*)(Wc[c] + (size_t)P.preSrc[i] * 32)));
            if (P.use16) execRuns<uint16_t, 8, NC>(P, P.tape16.data(), P.ut.data(), Wc, FNc);
            else execRuns<uint32_t, 1, NC>(P, P.tape32.data(), P.ut.data(), Wc, FNc);
            for (int j = 0; j < O; j++) {
                uint64_t h = hv[(size_t)t * O + j];
                for (int c = 0; c < NC; c++) {
                    const uint64_t* wv = (const uint64_t*)Wc[c] + (size_t)P.outSlot[j] * 4;
                    for (int k = 0; k < 4; k++) {
                        uint64_t w = wv[k];
                        if (!w) continue;
                        uint64_t* a = acc.data() + c * CH + k * 64;
                        while (w) { int b = __builtin_ctzll(w); w &= w - 1; a[b] ^= h; }
                    }
                }
            }
            for (int f = 0; f < F; f++)
                for (int c = 0; c < NC; c++)
                    _mm256_store_si256((__m256i*)(Wc[c] + (size_t)(2 + f) * 32), _mm256_load_si256((const __m256i*)(FNc[c] + (size_t)f * 32)));
        }
        for (int i = 0; i < NC * CH; i++) { int m = m0 + i; if (m < M) H[m] = acc[i]; }
        _aligned_free(Wmem); _aligned_free(FNmem);
    }
    return H;
}
