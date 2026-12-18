// solution.cpp v2 - AVX2 bit-parallel + slot reuse + type-run topo + OpenMP
#pragma GCC optimize ("O3")
#pragma GCC optimize ("unroll-loops")
#include <cstdint>
#include <cstdio>
#include <vector>
#include <cstring>
#include <algorithm>
#include <immintrin.h>
#include <mm_malloc.h>
#ifdef _OPENMP
#include <omp.h>
#endif

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

static inline uint64_t sm_fin(uint64_t z) {
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}
static inline uint64_t mix_64(uint64_t x) {
    x += 0x9E3779B97F4A7C15ULL;
    return sm_fin(x);
}

namespace {

struct Run { uint32_t start, end; uint8_t type; };

// fallback: simple correct simulator (used when slot count exceeds uint16 range)
std::vector<uint64_t> simulateGeneric(const Circuit& c) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, M = c.M, T = c.T;
    const int ffBase = 2 + I, gBase = ffBase + F, N = gBase + G;
    std::vector<uint64_t> H((size_t)((M + 63) / 64) * 64, 0);
    std::vector<int> topo; topo.reserve(G);
    if (G > 0) {
        std::vector<int> indeg(G, 0), outDeg(G, 0);
        for (int k = 0; k < G; k++) {
            if (c.in0[k] >= gBase) { outDeg[c.in0[k] - gBase]++; indeg[k]++; }
            if (c.type[k] != 6 && c.in1[k] >= gBase) { outDeg[c.in1[k] - gBase]++; indeg[k]++; }
            if (c.type[k] == 7 && c.in2[k] >= gBase) { outDeg[c.in2[k] - gBase]++; indeg[k]++; }
        }
        std::vector<int> off(G + 1, 0);
        for (int j = 0; j < G; j++) off[j + 1] = off[j] + outDeg[j];
        std::vector<int> adj(off[G]);
        std::vector<int> cur(off.begin(), off.end() - 1);
        for (int k = 0; k < G; k++) {
            if (c.in0[k] >= gBase) adj[cur[c.in0[k] - gBase]++] = k;
            if (c.type[k] != 6 && c.in1[k] >= gBase) adj[cur[c.in1[k] - gBase]++] = k;
            if (c.type[k] == 7 && c.in2[k] >= gBase) adj[cur[c.in2[k] - gBase]++] = k;
        }
        std::vector<int> q; q.reserve(G);
        for (int k = 0; k < G; k++) if (indeg[k] == 0) q.push_back(k);
        for (size_t qi = 0; qi < q.size(); qi++) {
            int k = q[qi]; topo.push_back(k);
            for (int e = off[k]; e < off[k + 1]; e++) if (--indeg[adj[e]] == 0) q.push_back(adj[e]);
        }
        if ((int)topo.size() < G) {
            std::vector<uint8_t> inT(G, 0);
            for (int k : topo) inT[k] = 1;
            for (int k = 0; k < G; k++) if (!inT[k]) topo.push_back(k);
        }
    }
    std::vector<uint64_t> mixTab((size_t)T * O);
    for (int t = 0; t < T; t++)
        for (int j = 0; j < O; j++) mixTab[(size_t)t * O + j] = mix_64((uint64_t)t * O + j);
    const int nChunks = (M + 63) / 64;
    int maxThreads = 1;
#ifdef _OPENMP
    maxThreads = omp_get_max_threads();
#endif
    std::vector<uint64_t> sigBuf((size_t)maxThreads * N), ffBuf((size_t)maxThreads * F);
#pragma omp parallel for schedule(static) num_threads(maxThreads)
    for (int chunk = 0; chunk < nChunks; chunk++) {
        int tid = 0;
#ifdef _OPENMP
        tid = omp_get_thread_num();
#endif
        uint64_t* sig = sigBuf.data() + (size_t)tid * N;
        uint64_t* newFF = ffBuf.data() + (size_t)tid * F;
        uint64_t rng[64];
        int base = chunk * 64;
        int cnt = std::min(64, M - base);
        for (int b = 0; b < 64; b++) rng[b] = mix_64(c.seed ^ (uint64_t)(base + b));
        memset(sig, 0, (size_t)N * sizeof(uint64_t));
        sig[1] = ~0ULL;
        for (int t = 0; t < T; t++) {
            for (int i = 0; i < I && i < 64; i++) sig[2 + i] = 0;
            for (int i = 64; i < I; i++) sig[2 + i] = 0;
            for (int b = 0; b < cnt; b++) {
                uint64_t s = rng[b] + 0x9E3779B97F4A7C15ULL;
                rng[b] = s;
                uint64_t r = sm_fin(s);
                while (r) {
                    int i = __builtin_ctzll(r);
                    if (i < I) sig[2 + i] |= 1ULL << b;
                    r &= r - 1;
                }
            }
            for (int ti = 0; ti < G; ti++) {
                int k = topo[ti];
                uint64_t a = sig[c.in0[k]], r;
                switch (c.type[k]) {
                    case 0: r = a & sig[c.in1[k]]; break;
                    case 1: r = a | sig[c.in1[k]]; break;
                    case 2: r = a ^ sig[c.in1[k]]; break;
                    case 3: r = ~(a & sig[c.in1[k]]); break;
                    case 4: r = ~(a | sig[c.in1[k]]); break;
                    case 5: r = ~(a ^ sig[c.in1[k]]); break;
                    case 6: r = ~a; break;
                    default: { uint64_t s = a, x = sig[c.in1[k]], y = sig[c.in2[k]]; r = x ^ ((x ^ y) & s); break; }
                }
                sig[gBase + k] = r;
            }
            for (int j = 0; j < O; j++) {
                uint64_t w = sig[c.out[j]];
                uint64_t mv = mixTab[(size_t)t * O + j];
                uint64_t* Hp = H.data() + base;
                while (w) { int b = __builtin_ctzll(w); Hp[b] ^= mv; w &= w - 1; }
            }
            for (int f = 0; f < F; f++) newFF[f] = sig[c.d[f]];
            memcpy(sig + ffBase, newFF, (size_t)F * sizeof(uint64_t));
        }
    }
    return H;
}

} // namespace

std::vector<uint64_t> simulate(const Circuit& c) {
    // ---- optional MUX expansion: MUX(s,a,b) => t1=a^b; t2=s&t1; out=a^t2 ----
    Circuit expStorage;
    const Circuit* cp = &c;
    bool expanded = false;
    {
        int G0 = c.G, nMux = 0;
        for (int k = 0; k < G0; k++) if (c.type[k] == 7) nMux++;
        if (G0 > 0 && nMux * 4 < G0 && nMux * 20 >= G0) {
            expanded = true;
            const int gB0 = 2 + c.I + c.F;
            expStorage.I = c.I; expStorage.F = c.F; expStorage.G = G0 + 2 * nMux;
            expStorage.O = c.O; expStorage.M = c.M; expStorage.T = c.T; expStorage.seed = c.seed;
            expStorage.d = c.d; expStorage.out = c.out;
            expStorage.type = c.type; expStorage.in0 = c.in0; expStorage.in1 = c.in1; expStorage.in2 = c.in2;
            expStorage.type.reserve(G0 + 2 * nMux);
            expStorage.in0.reserve(G0 + 2 * nMux);
            expStorage.in1.reserve(G0 + 2 * nMux);
            expStorage.in2.reserve(G0 + 2 * nMux);
            int j = 0;
            for (int k = 0; k < G0; k++) {
                if (c.type[k] != 7) continue;
                int s = c.in0[k], a = c.in1[k], b = c.in2[k];
                int t1 = gB0 + G0 + 2 * j, t2 = t1 + 1;
                expStorage.type.push_back(2); expStorage.in0.push_back(a); expStorage.in1.push_back(b); expStorage.in2.push_back(-1);
                expStorage.type.push_back(0); expStorage.in0.push_back(s); expStorage.in1.push_back(t1); expStorage.in2.push_back(-1);
                expStorage.type[k] = 2; expStorage.in0[k] = a; expStorage.in1[k] = t2; expStorage.in2[k] = -1;
                j++;
            }
            cp = &expStorage;
        }
    }
    const Circuit& cc = *cp;
    const int I = cc.I, F = cc.F, G = cc.G, O = cc.O, M = cc.M, T = cc.T;
    const int ffBase = 2 + I, gBase = ffBase + F;
    const uint64_t GAMMA = 0x9E3779B97F4A7C15ULL;

    // ---------- Pass 1: topo emission (bucket Kahn preferring last type, or DFS) ----------
    std::vector<int> emit; emit.reserve(G);
    auto computeOrder = [&](bool useDFS) -> bool {
        emit.clear();
        if (G == 0) return true;
        if (useDFS) {
            const int gB = gBase;
            std::vector<uint8_t> state(G, 0);
            std::vector<int> st, it;
            st.reserve(1024); it.reserve(1024);
            for (int s = 0; s < G; s++) {
                if (state[s]) continue;
                st.push_back(s); it.push_back(0); state[s] = 1;
                while (!st.empty()) {
                    int k = st.back();
                    int ins[3]; int ni = 0;
                    ins[ni++] = cc.in0[k];
                    if (cc.type[k] != 6) ins[ni++] = cc.in1[k];
                    if (cc.type[k] == 7) ins[ni++] = cc.in2[k];
                    int i = it.back();
                    bool adv = false;
                    while (i < ni) {
                        int sig = ins[i];
                        if (sig >= gB) {
                            int j = sig - gB;
                            if (state[j] == 0) { it.back() = i + 1; state[j] = 1; st.push_back(j); it.push_back(0); adv = true; break; }
                        }
                        i++;
                    }
                    if (adv) continue;
                    state[k] = 2; emit.push_back(k); st.pop_back(); it.pop_back();
                }
            }
            return (int)emit.size() == G;
        }
        std::vector<int> indeg(G, 0), outDeg(G, 0);
        for (int k = 0; k < G; k++) {
            if (cc.in0[k] >= gBase) { outDeg[cc.in0[k] - gBase]++; indeg[k]++; }
            if (cc.type[k] != 6 && cc.in1[k] >= gBase) { outDeg[cc.in1[k] - gBase]++; indeg[k]++; }
            if (cc.type[k] == 7 && cc.in2[k] >= gBase) { outDeg[cc.in2[k] - gBase]++; indeg[k]++; }
        }
        std::vector<int> off(G + 1, 0);
        for (int j = 0; j < G; j++) off[j + 1] = off[j] + outDeg[j];
        std::vector<int> adj(off[G]);
        {
            std::vector<int> cur(off.begin(), off.end() - 1);
            for (int k = 0; k < G; k++) {
                if (cc.in0[k] >= gBase) adj[cur[cc.in0[k] - gBase]++] = k;
                if (cc.type[k] != 6 && cc.in1[k] >= gBase) adj[cur[cc.in1[k] - gBase]++] = k;
                if (cc.type[k] == 7 && cc.in2[k] >= gBase) adj[cur[cc.in2[k] - gBase]++] = k;
            }
        }
        std::vector<int> head(8, -1), next(G, -1), bcnt(8, 0);
        int remaining = G;
        for (int k = 0; k < G; k++) if (indeg[k] == 0) { int t = cc.type[k]; next[k] = head[t]; head[t] = k; bcnt[t]++; }
        int lastType = -1;
        while (remaining > 0) {
            int t = -1;
            if (lastType >= 0 && head[lastType] >= 0) t = lastType;
            else {
                int best = -1, bestCnt = -1;
                for (int x = 0; x < 8; x++) if (head[x] >= 0 && bcnt[x] > bestCnt) { bestCnt = bcnt[x]; best = x; }
                t = best;
            }
            if (t < 0) break;
            int k = head[t]; head[t] = next[k]; bcnt[t]--;
            lastType = t;
            emit.push_back(k);
            remaining--;
            for (int e = off[k]; e < off[k + 1]; e++) {
                int j = adj[e];
                if (--indeg[j] == 0) { int tj = cc.type[j]; next[j] = head[tj]; head[tj] = j; bcnt[tj]++; }
            }
        }
        return (int)emit.size() == G;
    };
    if (!computeOrder(false)) return simulateGeneric(c);

    // ---------- bounded-deviation Kahn order: DFS baseline + type-grouped emission within deviation window D ----------
    // Linear time; wStart only advances past emitted positions, so the gate at wStart is always ready (no deadlock).
    auto computeDevDFS = [&](int D) -> bool {
        emit.clear();
        if (G == 0) return true;
        const int gB = gBase;
        std::vector<int> dfs; dfs.reserve(G);
        {
            std::vector<uint8_t> state(G, 0);
            std::vector<int> st, it;
            for (int s = 0; s < G; s++) {
                if (state[s]) continue;
                st.push_back(s); it.push_back(0); state[s] = 1;
                while (!st.empty()) {
                    int k = st.back();
                    int ins[3]; int ni = 0;
                    ins[ni++] = cc.in0[k];
                    if (cc.type[k] != 6) ins[ni++] = cc.in1[k];
                    if (cc.type[k] == 7) ins[ni++] = cc.in2[k];
                    int i = it.back();
                    bool adv = false;
                    while (i < ni) {
                        int sig = ins[i];
                        if (sig >= gB) {
                            int j = sig - gB;
                            if (state[j] == 0) { it.back() = i + 1; state[j] = 1; st.push_back(j); it.push_back(0); adv = true; break; }
                        }
                        i++;
                    }
                    if (adv) continue;
                    state[k] = 2; dfs.push_back(k); st.pop_back(); it.pop_back();
                }
            }
        }
        if ((int)dfs.size() < G) return false;
        std::vector<int> pos1(G);
        for (int i = 0; i < G; i++) pos1[dfs[i]] = i;
        std::vector<int> indeg2(G, 0), outDeg(G, 0);
        for (int k = 0; k < G; k++) {
            if (cc.in0[k] >= gB) { outDeg[cc.in0[k] - gB]++; indeg2[k]++; }
            if (cc.type[k] != 6 && cc.in1[k] >= gB) { outDeg[cc.in1[k] - gB]++; indeg2[k]++; }
            if (cc.type[k] == 7 && cc.in2[k] >= gB) { outDeg[cc.in2[k] - gB]++; indeg2[k]++; }
        }
        std::vector<int> off(G + 1, 0);
        for (int j = 0; j < G; j++) off[j + 1] = off[j] + outDeg[j];
        std::vector<int> adj(off[G]);
        {
            std::vector<int> cur(off.begin(), off.end() - 1);
            for (int k = 0; k < G; k++) {
                if (cc.in0[k] >= gB) adj[cur[cc.in0[k] - gB]++] = k;
                if (cc.type[k] != 6 && cc.in1[k] >= gB) adj[cur[cc.in1[k] - gB]++] = k;
                if (cc.type[k] == 7 && cc.in2[k] >= gB) adj[cur[cc.in2[k] - gB]++] = k;
            }
        }
        std::vector<uint8_t> st8(G, 0); // 0 not ready, 1 ready, 2 emitted
        int wStart = 0, wEnd = D < G ? D : G;
        std::vector<int> winReady, emitBuf, remain;
        for (int k = 0; k < G; k++) if (indeg2[k] == 0) {
            st8[k] = 1;
            if (pos1[k] < wEnd) winReady.push_back(k);
        }
        int lastType = -1, remaining = G;
        long long ops = 0;
        const long long budget = 60000000;
        while (remaining > 0) {
            if (winReady.empty()) return false; // safety; provably unreachable for a DAG
            int pickType = -1;
            for (int k : winReady) if (cc.type[k] == lastType) { pickType = lastType; break; }
            if (pickType < 0) {
                int bestPos = G + 1;
                for (int k : winReady) if (pos1[k] < bestPos) { bestPos = pos1[k]; pickType = cc.type[k]; }
            }
            emitBuf.clear(); remain.clear();
            for (int k : winReady) {
                if (cc.type[k] == pickType) emitBuf.push_back(k); else remain.push_back(k);
            }
            std::stable_sort(emitBuf.begin(), emitBuf.end(), [&](int a, int b) { return pos1[a] < pos1[b]; });
            winReady.swap(remain);
            for (int k : emitBuf) {
                st8[k] = 2; emit.push_back(k); remaining--;
                lastType = pickType;
                for (int e = off[k]; e < off[k + 1]; e++) {
                    int j = adj[e];
                    if (--indeg2[j] == 0) { st8[j] = 1; if (pos1[j] < wEnd) winReady.push_back(j); }
                }
            }
            while (wStart < G && st8[dfs[wStart]] == 2) wStart++;
            int newEnd = wStart + D; if (newEnd > G) newEnd = G;
            if (newEnd > wEnd) {
                for (int p = wEnd; p < newEnd; p++) {
                    if (++ops > budget) return false;
                    int k = dfs[p];
                    if (st8[k] == 1) winReady.push_back(k);
                }
                wEnd = newEnd;
            }
            ops += (long long)emitBuf.size();
            if (ops > budget) return false;
        }
        return (int)emit.size() == G;
    };


    // ---------- Pass 2+3: lastUse + linear-scan slot allocation ----------
    std::vector<int> slotOf(G, -1);
    int S = 0, dummySlot = 0;
    auto allocSlots = [&]() -> int {
        std::vector<int> pos(G), lastUse(G, -1);
        for (int i = 0; i < G; i++) pos[emit[i]] = i;
        for (int i = 0; i < G; i++) {
            int k = emit[i];
            if (cc.in0[k] >= gBase) lastUse[cc.in0[k] - gBase] = i;
            if (cc.type[k] != 6 && cc.in1[k] >= gBase) lastUse[cc.in1[k] - gBase] = i;
            if (cc.type[k] == 7 && cc.in2[k] >= gBase) lastUse[cc.in2[k] - gBase] = i;
        }
        for (int f = 0; f < F; f++) if (cc.d[f] >= gBase) lastUse[cc.d[f] - gBase] = G;
        for (int j = 0; j < O; j++) if (cc.out[j] >= gBase) lastUse[cc.out[j] - gBase] = G;
        // counting sort by lastUse (bucket = lastUse+1 in [0, G+1])
        std::vector<int> cnt(G + 2, 0);
        for (int k = 0; k < G; k++) cnt[lastUse[k] + 1]++;
        std::vector<int> off(G + 3, 0);
        for (int i = 0; i < G + 2; i++) off[i + 1] = off[i] + cnt[i];
        std::vector<int> byLU(off[G + 2]);
        {
            std::vector<int> cur(off.begin(), off.end() - 1);
            for (int k = 0; k < G; k++) byLU[cur[lastUse[k] + 1]++] = k;
        }
        std::fill(slotOf.begin(), slotOf.end(), -1);
        std::vector<int> freeList; freeList.reserve(G);
        int nextSlot = gBase, maxSlot = gBase - 1;
        size_t luPtr = 0;
        for (int i = 0; i < G; i++) {
            while (luPtr < byLU.size() && lastUse[byLU[luPtr]] == i - 1) {
                int k = byLU[luPtr++];
                if (slotOf[k] >= 0) freeList.push_back(slotOf[k]);
            }
            int k = emit[i];
            int s;
            if (lastUse[k] < 0) s = -1;
            else if (!freeList.empty()) { s = freeList.back(); freeList.pop_back(); }
            else s = nextSlot++;
            slotOf[k] = s;
            if (s > maxSlot) maxSlot = s;
        }
        dummySlot = maxSlot + 1;
        return dummySlot + 1;
    };
    // ---- order selection: bucketKahn first; bounded-deviation DFS only when bucketKahn needs too many slots ----
    int SA = allocSlots();
    int chosen = 0;
    std::vector<int> emitB;
    int SB = SA;
    if (SA > 65535 && G > 0) {
        bool okB = computeDevDFS(32768);
        SB = okB ? allocSlots() : 0x7fffffff;
        emitB = emit;
        if (okB && SB <= 65535) chosen = 1;
        else {
            bool okC = computeDevDFS(8192);
            int SC = okC ? allocSlots() : 0x7fffffff;
            if (okC && SC <= 65535) { chosen = 1; SB = SC; emitB = emit; }
            else {
                bool okD = computeOrder(true);
                int SD = okD ? allocSlots() : 0x7fffffff;
                if (okD && SD <= 65535) { chosen = 2; SB = SD; }
                else return simulateGeneric(c);
            }
        }
    }
    if (chosen == 1) { emit = emitB; S = SB; }
    else S = (chosen == 2) ? SB : SA;
#ifdef DIAG
    {
        int nA = 0;
        for (int i = 0; i < G; ) { int t = cc.type[emit[i]]; int j = i; while (j < G && cc.type[emit[j]] == t) j++; nA++; i = j; }
        fprintf(stderr, "[diag] chosen=%d SA=%d SB=%d avgRun=%.2f S=%d\n", chosen, SA, SB, nA ? (double)G / nA : 0.0, S);
    }
#endif
#ifdef DIAG
    fprintf(stderr, "[diag] S=%d dummy=%d G=%d\n", S, dummySlot, G);
#endif

    auto sigSlot = [&](int sig) -> int {
        if (sig < gBase) return sig;
        int s = slotOf[sig - gBase];
        return s < 0 ? dummySlot : s;
    };

    // ---------- Pass 4: build compact descriptors ----------
    std::vector<uint16_t> a_in0, a_in1, a_out;   // 2-input types 0..5
    std::vector<uint16_t> n_in0, n_out;          // NOT
    std::vector<uint16_t> m_s, m_a, m_b, m_out;  // MUX
    std::vector<Run> runs;
    a_in0.reserve(G); a_in1.reserve(G); a_out.reserve(G);
    {
        int lastType = -1;
        for (int i = 0; i < G; i++) {
            int k = emit[i];
            int t = cc.type[k];
            if (t != lastType) {
                uint32_t st = (t == 6) ? (uint32_t)n_in0.size() : (t == 7) ? (uint32_t)m_s.size() : (uint32_t)a_in0.size();
                runs.push_back(Run{st, st, (uint8_t)t});
                lastType = t;
            }
            uint16_t s0 = (uint16_t)sigSlot(cc.in0[k]);
            if (t == 6) {
                n_in0.push_back(s0);
                n_out.push_back((uint16_t)sigSlot(gBase + k));
            } else if (t == 7) {
                m_s.push_back(s0);
                m_a.push_back((uint16_t)sigSlot(cc.in1[k]));
                m_b.push_back((uint16_t)sigSlot(cc.in2[k]));
                m_out.push_back((uint16_t)sigSlot(gBase + k));
            } else {
                a_in0.push_back(s0);
                a_in1.push_back((uint16_t)sigSlot(cc.in1[k]));
                a_out.push_back((uint16_t)sigSlot(gBase + k));
            }
            runs.back().end = (t == 6) ? (uint32_t)n_in0.size() : (t == 7) ? (uint32_t)m_s.size() : (uint32_t)a_in0.size();
        }
    }
    std::vector<uint16_t> dSlot(F), oSlot(O);
    for (int f = 0; f < F; f++) dSlot[f] = (uint16_t)sigSlot(cc.d[f]);
    for (int j = 0; j < O; j++) oSlot[j] = (uint16_t)sigSlot(cc.out[j]);
    bool noFFEdge = true;
    for (int f = 0; f < F; f++) if (cc.d[f] >= ffBase && cc.d[f] < gBase) { noFFEdge = false; break; }

    // ---- decide eval style: runs vs branchless ----
    double avgRun = runs.empty() ? 1e9 : (double)G / runs.size();
    bool useBranchless = (avgRun < 4.0);
#ifdef FORCE_BRANCHLESS
    useBranchless = true;
#endif
#ifdef FORCE_RUNS
    useBranchless = false;
#endif
    // unified branchless descriptors
    std::vector<uint16_t> u_in0, u_in1, u_in2, u_out;
    std::vector<uint8_t> u_mask;
    if (useBranchless) {
        u_in0.reserve(G); u_in1.reserve(G); u_in2.reserve(G); u_out.reserve(G); u_mask.reserve(G);
        for (int i = 0; i < G; i++) {
            int k = emit[i];
            int t = cc.type[k];
            uint16_t s0 = (uint16_t)sigSlot(cc.in0[k]);
            uint16_t s1 = 0, s2 = 0; // slot 0 = const 0
            uint8_t m = 0;
            if (t == 6) { m = 0x05; } // NOT: M1|C, b=0 -> ~a
            else if (t == 7) { s1 = (uint16_t)sigSlot(cc.in1[k]); s2 = (uint16_t)sigSlot(cc.in2[k]); m = 0x08; }
            else {
                s1 = (uint16_t)sigSlot(cc.in1[k]);
                switch (t) {
                    case 0: m = 0x02; break; // AND: M2
                    case 1: m = 0x03; break; // OR: M1|M2
                    case 2: m = 0x01; break; // XOR: M1
                    case 3: m = 0x06; break; // NAND: M2|C
                    case 4: m = 0x07; break; // NOR: M1|M2|C
                    default: m = 0x05; break; // XNOR: M1|C
                }
            }
            u_in0.push_back(s0); u_in1.push_back(s1); u_in2.push_back(s2);
            u_out.push_back((uint16_t)sigSlot(gBase + k));
            u_mask.push_back(m);
        }
    }

    // ---------- mix table ----------
    std::vector<uint64_t> mixTab((size_t)T * O);
    for (int t = 0; t < T; t++)
        for (int j = 0; j < O; j++) mixTab[(size_t)t * O + j] = mix_64((uint64_t)t * O + j);

    // ---------- simulation ----------
    const int nPasses = (M + 255) / 256;
    std::vector<uint64_t> H((size_t)nPasses * 256, 0);
    int maxThreads = 1;
#ifdef _OPENMP
    maxThreads = omp_get_max_threads();
#endif
    const int nThreads = std::max(1, std::min(maxThreads, nPasses));
    const size_t slotsPerThread = (size_t)S;
    __m256i* slotsBuf = (__m256i*)_mm_malloc((size_t)nThreads * slotsPerThread * sizeof(__m256i), 64);
    __m256i* newFFBuf = (__m256i*)_mm_malloc((size_t)nThreads * (F > 0 ? F : 1) * sizeof(__m256i), 64);
    if (!slotsBuf || !newFFBuf) { _mm_free(slotsBuf); _mm_free(newFFBuf); return simulateGeneric(c); }
    const int nRuns = (int)runs.size();
    const Run* runsPtr = runs.data();
    const uint16_t* a_in0p = a_in0.data(); const uint16_t* a_in1p = a_in1.data(); const uint16_t* a_outp = a_out.data();
    const uint16_t* n_in0p = n_in0.data(); const uint16_t* n_outp = n_out.data();
    const uint16_t* m_sp = m_s.data(); const uint16_t* m_ap = m_a.data(); const uint16_t* m_bp = m_b.data(); const uint16_t* m_outp = m_out.data();
    const uint16_t* dSlotp = dSlot.data(); const uint16_t* oSlotp = oSlot.data();
    const uint64_t* mixTabp = mixTab.data();
    // mask table: bit0=M1, bit1=M2, bit2=C, bit3=mMux
    static __m256i maskTab[16][4];
    static bool maskTabInit = false;
    if (!maskTabInit) {
        for (int m = 0; m < 16; m++)
            for (int b = 0; b < 4; b++)
                maskTab[m][b] = _mm256_set1_epi64x((m >> b) & 1 ? -1 : 0);
        maskTabInit = true;
    }
    const uint16_t* u_in0p = u_in0.data(); const uint16_t* u_in1p = u_in1.data();
    const uint16_t* u_in2p = u_in2.data(); const uint16_t* u_outp = u_out.data();
    const uint8_t* u_maskp = u_mask.data();
#ifdef DIAG
    {
        double setupMs = 0;
        long long runLen = 0;
        for (auto& r : runs) runLen += (r.end - r.start);
        fprintf(stderr, "[diag] runs=%d avgRunLen=%.2f setupMs=%.1f nThreads=%d nPasses=%d\n",
                (int)runs.size(), runs.empty() ? 0 : (double)runLen / runs.size(), setupMs, nThreads, nPasses);
    }
#endif

#pragma omp parallel num_threads(nThreads)
    {
        int tid = 0;
#ifdef _OPENMP
        tid = omp_get_thread_num();
#endif
        __m256i* slots = slotsBuf + (size_t)tid * slotsPerThread;
        __m256i* newFF = newFFBuf + (size_t)tid * (F > 0 ? F : 1);
#pragma omp for schedule(static)
        for (int p = 0; p < nPasses; p++) {
            const int gbase = p * 256;
            uint64_t rngState[256];
            for (int b = 0; b < 256; b++) rngState[b] = mix_64(cc.seed ^ (uint64_t)(gbase + b));
            memset(slots, 0, (size_t)S * sizeof(__m256i));
            slots[1] = _mm256_set1_epi64x(-1);
            uint64_t* Hp = H.data() + (size_t)p * 256;
            uint64_t piw[4][64];
            for (int t = 0; t < T; t++) {
                // ---- PI words ----
                memset(piw, 0, sizeof(piw));
                for (int w = 0; w < 4; w++) {
                    for (int b = 0; b < 64; b++) {
                        uint64_t s = rngState[w * 64 + b] + GAMMA;
                        rngState[w * 64 + b] = s;
                        uint64_t r = sm_fin(s);
                        uint64_t* pw = piw[w];
                        while (r) {
                            int i = __builtin_ctzll(r);
                            if (i < I) pw[i] |= 1ULL << b;
                            r &= r - 1;
                        }
                    }
                }
                for (int i = 0; i < I && i < 64; i++)
                    slots[2 + i] = _mm256_set_epi64x((long long)piw[3][i], (long long)piw[2][i], (long long)piw[1][i], (long long)piw[0][i]);
                for (int i = 64; i < I; i++) slots[2 + i] = _mm256_setzero_si256();
                // ---- gates ----
                if (useBranchless) {
                    if (expanded) {
                        // all gates are 2-input (MUX pre-split); NOT via in1=const0 slot
                        for (int i = 0; i < G; i++) {
                            __m256i a = _mm256_loadu_si256((const __m256i*)(slots + u_in0p[i]));
                            __m256i b = _mm256_loadu_si256((const __m256i*)(slots + u_in1p[i]));
                            int m = u_maskp[i];
                            __m256i M1 = maskTab[m][0], M2 = maskTab[m][1], Cm = maskTab[m][2];
                            __m256i u = _mm256_and_si256(a, b);
                            __m256i w = _mm256_xor_si256(a, b);
                            __m256i r = _mm256_xor_si256(_mm256_xor_si256(_mm256_and_si256(w, M1), _mm256_and_si256(u, M2)), Cm);
                            _mm256_storeu_si256((__m256i*)(slots + u_outp[i]), r);
                        }
                    } else {
                    for (int i = 0; i < G; i++) {
                        __m256i a = _mm256_loadu_si256((const __m256i*)(slots + u_in0p[i]));
                        __m256i b = _mm256_loadu_si256((const __m256i*)(slots + u_in1p[i]));
                        __m256i cc2 = _mm256_loadu_si256((const __m256i*)(slots + u_in2p[i]));
                        int m = u_maskp[i];
                        __m256i M1 = maskTab[m][0], M2 = maskTab[m][1], Cm = maskTab[m][2], mM = maskTab[m][3];
                        __m256i u = _mm256_and_si256(a, b);
                        __m256i w = _mm256_xor_si256(a, b);
                        __m256i r2 = _mm256_xor_si256(_mm256_xor_si256(_mm256_and_si256(w, M1), _mm256_and_si256(u, M2)), Cm);
                        __m256i rMux = _mm256_xor_si256(b, _mm256_and_si256(_mm256_xor_si256(b, cc2), a));
                        __m256i r = _mm256_xor_si256(r2, _mm256_and_si256(_mm256_xor_si256(r2, rMux), mM));
                        _mm256_storeu_si256((__m256i*)(slots + u_outp[i]), r);
                    }
                    }
                } else for (int ri = 0; ri < nRuns; ri++) {
                    const Run& run = runsPtr[ri];
                    uint32_t i0 = run.start, i1 = run.end;
                    switch (run.type) {
                        case 0:
                            for (uint32_t i = i0; i < i1; i++) {
                                __m256i a = _mm256_loadu_si256((const __m256i*)(slots + a_in0p[i]));
                                __m256i b = _mm256_loadu_si256((const __m256i*)(slots + a_in1p[i]));
                                _mm256_storeu_si256((__m256i*)(slots + a_outp[i]), _mm256_and_si256(a, b));
                            }
                            break;
                        case 1:
                            for (uint32_t i = i0; i < i1; i++) {
                                __m256i a = _mm256_loadu_si256((const __m256i*)(slots + a_in0p[i]));
                                __m256i b = _mm256_loadu_si256((const __m256i*)(slots + a_in1p[i]));
                                _mm256_storeu_si256((__m256i*)(slots + a_outp[i]), _mm256_or_si256(a, b));
                            }
                            break;
                        case 2:
                            for (uint32_t i = i0; i < i1; i++) {
                                __m256i a = _mm256_loadu_si256((const __m256i*)(slots + a_in0p[i]));
                                __m256i b = _mm256_loadu_si256((const __m256i*)(slots + a_in1p[i]));
                                _mm256_storeu_si256((__m256i*)(slots + a_outp[i]), _mm256_xor_si256(a, b));
                            }
                            break;
                        case 3:
                            for (uint32_t i = i0; i < i1; i++) {
                                __m256i a = _mm256_loadu_si256((const __m256i*)(slots + a_in0p[i]));
                                __m256i b = _mm256_loadu_si256((const __m256i*)(slots + a_in1p[i]));
                                _mm256_storeu_si256((__m256i*)(slots + a_outp[i]), _mm256_andnot_si256(_mm256_and_si256(a, b), _mm256_set1_epi64x(-1)));
                            }
                            break;
                        case 4:
                            for (uint32_t i = i0; i < i1; i++) {
                                __m256i a = _mm256_loadu_si256((const __m256i*)(slots + a_in0p[i]));
                                __m256i b = _mm256_loadu_si256((const __m256i*)(slots + a_in1p[i]));
                                _mm256_storeu_si256((__m256i*)(slots + a_outp[i]), _mm256_andnot_si256(_mm256_or_si256(a, b), _mm256_set1_epi64x(-1)));
                            }
                            break;
                        case 5:
                            for (uint32_t i = i0; i < i1; i++) {
                                __m256i a = _mm256_loadu_si256((const __m256i*)(slots + a_in0p[i]));
                                __m256i b = _mm256_loadu_si256((const __m256i*)(slots + a_in1p[i]));
                                _mm256_storeu_si256((__m256i*)(slots + a_outp[i]), _mm256_andnot_si256(_mm256_xor_si256(a, b), _mm256_set1_epi64x(-1)));
                            }
                            break;
                        case 6:
                            for (uint32_t i = i0; i < i1; i++) {
                                __m256i a = _mm256_loadu_si256((const __m256i*)(slots + n_in0p[i]));
                                _mm256_storeu_si256((__m256i*)(slots + n_outp[i]), _mm256_xor_si256(a, _mm256_set1_epi64x(-1)));
                            }
                            break;
                        default:
                            for (uint32_t i = i0; i < i1; i++) {
                                __m256i s = _mm256_loadu_si256((const __m256i*)(slots + m_sp[i]));
                                __m256i a = _mm256_loadu_si256((const __m256i*)(slots + m_ap[i]));
                                __m256i b = _mm256_loadu_si256((const __m256i*)(slots + m_bp[i]));
                                __m256i r = _mm256_xor_si256(a, _mm256_and_si256(_mm256_xor_si256(a, b), s));
                                _mm256_storeu_si256((__m256i*)(slots + m_outp[i]), r);
                            }
                            break;
                    }
                }
                // ---- outputs ----
                for (int j = 0; j < O; j++) {
                    __m256i w = _mm256_loadu_si256((const __m256i*)(slots + oSlotp[j]));
                    uint64_t ww[4];
                    _mm256_storeu_si256((__m256i*)ww, w);
                    uint64_t mv = mixTabp[(size_t)t * O + j];
                    for (int lane = 0; lane < 4; lane++) {
                        uint64_t x = ww[lane];
                        uint64_t* Hq = Hp + lane * 64;
                        while (x) {
                            int b = __builtin_ctzll(x);
                            Hq[b] ^= mv;
                            x &= x - 1;
                        }
                    }
                }
                // ---- FF update ----
                if (noFFEdge) {
                    for (int f = 0; f < F; f++)
                        _mm256_storeu_si256((__m256i*)(slots + ffBase + f), _mm256_loadu_si256((const __m256i*)(slots + dSlotp[f])));
                } else {
                    for (int f = 0; f < F; f++)
                        _mm256_storeu_si256((__m256i*)(newFF + f), _mm256_loadu_si256((const __m256i*)(slots + dSlotp[f])));
                    for (int f = 0; f < F; f++)
                        _mm256_storeu_si256((__m256i*)(slots + ffBase + f), _mm256_loadu_si256((const __m256i*)(newFF + f)));
                }
            }
        }
    }
    H.resize(M);
    _mm_free(slotsBuf);
    _mm_free(newFFBuf);
    return H;
}
