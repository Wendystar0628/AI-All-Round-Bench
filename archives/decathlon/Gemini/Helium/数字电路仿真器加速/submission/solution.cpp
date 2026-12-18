#include <algorithm>
#include <cstdint>
#include <cstring>
#include <immintrin.h>
#include <malloc.h>
#include <map>
#include <omp.h>
#include <tuple>
#include <vector>
#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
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

static inline void transpose64x64_fixed(uint64_t a[64]) {
    uint64_t t;
    for (int j = 32; j > 0; j >>= 1) {
        uint64_t m;
        if (j == 32) m = 0x00000000FFFFFFFFULL;
        else if (j == 16) m = 0x0000FFFF0000FFFFULL;
        else if (j == 8) m = 0x00FF00FF00FF00FFULL;
        else if (j == 4) m = 0x0F0F0F0F0F0F0F0FULL;
        else if (j == 2) m = 0x3333333333333333ULL;
        else m = 0x5555555555555555ULL;
        for (int k = 0; k < 64; k = (k + j + 1) & ~j) {
            t = ((a[k] >> j) ^ a[k + j]) & m;
            a[k + j] ^= t;
            a[k] ^= (t << j);
        }
    }
}

static inline void transpose64x64_avx2(__m256i a[64]) {
    const __m256i m32 = _mm256_set1_epi64x(0x00000000FFFFFFFFLL);
    const __m256i m16 = _mm256_set1_epi64x(0x0000FFFF0000FFFFLL);
    const __m256i m8  = _mm256_set1_epi64x(0x00FF00FF00FF00FFLL);
    const __m256i m4  = _mm256_set1_epi64x(0x0F0F0F0F0F0F0F0FLL);
    const __m256i m2  = _mm256_set1_epi64x(0x3333333333333333LL);
    const __m256i m1  = _mm256_set1_epi64x(0x5555555555555555LL);
    for (int k = 0; k < 32; k++) { __m256i t = _mm256_and_si256(_mm256_xor_si256(_mm256_srli_epi64(a[k], 32), a[k+32]), m32); a[k+32] = _mm256_xor_si256(a[k+32], t); a[k] = _mm256_xor_si256(a[k], _mm256_slli_epi64(t, 32)); }
    for (int k = 0; k < 64; k = (k + 17) & ~16) { __m256i t = _mm256_and_si256(_mm256_xor_si256(_mm256_srli_epi64(a[k], 16), a[k+16]), m16); a[k+16] = _mm256_xor_si256(a[k+16], t); a[k] = _mm256_xor_si256(a[k], _mm256_slli_epi64(t, 16)); }
    for (int k = 0; k < 64; k = (k + 9) & ~8)  { __m256i t = _mm256_and_si256(_mm256_xor_si256(_mm256_srli_epi64(a[k], 8), a[k+8]), m8); a[k+8] = _mm256_xor_si256(a[k+8], t); a[k] = _mm256_xor_si256(a[k], _mm256_slli_epi64(t, 8)); }
    for (int k = 0; k < 64; k = (k + 5) & ~4)  { __m256i t = _mm256_and_si256(_mm256_xor_si256(_mm256_srli_epi64(a[k], 4), a[k+4]), m4); a[k+4] = _mm256_xor_si256(a[k+4], t); a[k] = _mm256_xor_si256(a[k], _mm256_slli_epi64(t, 4)); }
    for (int k = 0; k < 64; k = (k + 3) & ~2)  { __m256i t = _mm256_and_si256(_mm256_xor_si256(_mm256_srli_epi64(a[k], 2), a[k+2]), m2); a[k+2] = _mm256_xor_si256(a[k+2], t); a[k] = _mm256_xor_si256(a[k], _mm256_slli_epi64(t, 2)); }
    for (int k = 0; k < 64; k += 2)            { __m256i t = _mm256_and_si256(_mm256_xor_si256(_mm256_srli_epi64(a[k], 1), a[k+1]), m1); a[k+1] = _mm256_xor_si256(a[k+1], t); a[k] = _mm256_xor_si256(a[k], _mm256_slli_epi64(t, 1)); }
}

struct FlatU64Map {
    struct E { uint64_t k; int32_t v; };
    std::vector<E> tab; size_t mask = 0, used = 0;
    void init(size_t expect) { size_t cap = 16; while (cap < expect * 2) cap <<= 1; tab.assign(cap, {0, -1}); mask = cap - 1; used = 0; }
    static inline size_t hk(uint64_t k) { k ^= k >> 30; k *= 0xBF58476D1CE4E5B9ULL; k ^= k >> 27; k *= 0x94D049BB133111EBULL; return (size_t)(k ^ (k >> 31)); }
    void grow() {
        size_t nc = tab.size() * 2; std::vector<E> nt(nc, {0, -1}); size_t nm = nc - 1;
        for (const E& e : tab) if (e.v != -1) { size_t i = hk(e.k) & nm; while (nt[i].v != -1) i = (i + 1) & nm; nt[i] = e; }
        tab.swap(nt); mask = nm;
    }
    inline int32_t find(uint64_t k) const { for (size_t i = hk(k) & mask; ; i = (i + 1) & mask) { if (tab[i].v == -1) return -1; if (tab[i].k == k) return tab[i].v; } }
    inline void insert(uint64_t k, int32_t v) { if ((used + 1) * 10 >= tab.size() * 7) grow(); size_t i = hk(k) & mask; while (tab[i].v != -1) i = (i + 1) & mask; tab[i] = {k, v}; used++; }
};

enum NormOp : uint8_t { OP_AND = 0, OP_ANDN = 1, OP_OR = 2, OP_XOR = 3, OP_MUX = 4 };
struct RawGate { uint8_t op; int a, b, s; };
struct CompOp { uint8_t op; uint8_t b_inv; uint16_t pad; int a, b, s; };
struct StoreOp { int target_idx; int src_sig; };

struct OptimizedDAG {
    int eff_I, F, O, num_gates, num_slots;
    std::vector<CompOp> ops;
    std::vector<int> ff_store_head, out_store_head;
    std::vector<std::pair<int, uint8_t>> ff_stores, out_stores;
    std::vector<int> ff_store_next, out_store_next;
    std::vector<StoreOp> static_ff_stores, static_out_stores;
    std::vector<int> last_use;
};

// Fast single-DFS fold (NO CSR edges, NO FlatStrash!) -> exact folded DCE + packed 16B RawGate + lvl
// -> Sethi-Ullman level-guided DFS postorder emitting polarity-normalized CompOp + last_use!
static OptimizedDAG build_dag_fast(const Circuit& c, int force_eff_I = -1, bool prefer_raw = false) {
    OptimizedDAG dag;
    const int I = c.I, F = c.F, G = c.G, O = c.O;
    const int eff_I = (force_eff_I >= 0) ? force_eff_I : std::min(I, 64);
    dag.eff_I = eff_I; dag.F = F; dag.O = O; dag.num_slots = 16;
    const int ff0 = I + 2, g0 = I + F + 2;
    const int gbase_fin = eff_I + F;
    const int base_g = 1 + gbase_fin;

    std::vector<int> rep(g0 + G, 0);
    rep[0] = 0; rep[1] = 1;
    for (int i = 0; i < eff_I; i++) rep[2 + i] = (1 + i) << 1;
    for (int i = eff_I; i < I; i++) rep[2 + i] = 0;
    for (int f = 0; f < F; f++) rep[ff0 + f] = (1 + eff_I + f) << 1;

    std::vector<RawGate> raw; raw.reserve(G);
    std::vector<int> lvl; lvl.reserve(G);
    int next_id = base_g;
    auto rl = [&](int sig) -> int { int idx = (sig >> 1) - base_g; return idx >= 0 ? lvl[idx] : 0; };
    auto mk_and = [&](int a, int b) -> int {
        if (a == 0 || b == 0) return 0; if (a == 1) return b; if (b == 1) return a;
        if (a == b) return a; if ((a ^ b) == 1) return 0;
        int r = next_id++ << 1; raw.push_back({0, a, b, 0}); lvl.push_back(std::max(rl(a), rl(b)) + 1); return r;
    };
    auto mk_xor = [&](int a, int b) -> int {
        if (a == 0) return b; if (b == 0) return a; if (a == 1) return b ^ 1; if (b == 1) return a ^ 1;
        if (a == b) return 0; if ((a ^ b) == 1) return 1;
        int inv = (a & 1) ^ (b & 1); a &= ~1; b &= ~1;
        int r = next_id++ << 1; raw.push_back({2, a, b, 0}); lvl.push_back(std::max(rl(a), rl(b)) + 1); return r ^ inv;
    };
    auto mk_mux = [&](int s, int a, int b) -> int {
        if (s == 0) return a; if (s == 1) return b; if (a == b) return a;
        if ((a ^ b) == 1) return mk_xor(s, a);
        if (a == 0) return mk_and(s, b); if (a == 1) return mk_and(s, b ^ 1) ^ 1;
        if (b == 0) return mk_and(s ^ 1, a); if (b == 1) return mk_and(s ^ 1, a ^ 1) ^ 1;
        if (s == a) return mk_and(s, b); if ((s ^ a) == 1) return mk_and(s, b ^ 1) ^ 1;
        if (s == b) return mk_and(s ^ 1, a ^ 1) ^ 1; if ((s ^ b) == 1) return mk_and(s ^ 1, a);
        if (s & 1) { s ^= 1; std::swap(a, b); }
        int inv = a & 1; a ^= inv; b ^= inv;
        int r = next_id++ << 1; raw.push_back({3, a, b, s}); lvl.push_back(std::max({rl(a), rl(b), rl(s)}) + 1); return r ^ inv;
    };

    // Pass 1: single DFS directly from out/d on c (ZERO CSR edge array!) folding const/self-eq/NOT + lvl!
    const uint8_t* tp = c.type.data();
    const int* i0 = c.in0.data();
    const int* i1 = c.in1.data();
    const int* i2 = c.in2.data();
    std::vector<uint8_t> vis(G, 0);
    std::vector<int> dfs; dfs.reserve(G + 64);
    auto fold_root = [&](int root_sig) {
        if (root_sig < g0) return;
        int rg = root_sig - g0; if (vis[rg] == 2) return;
        dfs.push_back(rg);
        while (!dfs.empty()) {
            int k = dfs.back(); uint8_t st = vis[k];
            if (st == 2) { dfs.pop_back(); continue; }
            int t = tp[k];
            if (st == 0) {
                vis[k] = 1;
                int s0 = i0[k]; if (s0 >= g0 && vis[s0 - g0] == 0) dfs.push_back(s0 - g0);
                if (t != 6) {
                    int s1 = i1[k]; if (s1 >= g0 && vis[s1 - g0] == 0) dfs.push_back(s1 - g0);
                    if (t == 7) { int s2 = i2[k]; if (s2 >= g0 && vis[s2 - g0] == 0) dfs.push_back(s2 - g0); }
                }
                continue;
            }
            dfs.pop_back(); vis[k] = 2;
            int a = rep[i0[k]], b = (t != 6) ? rep[i1[k]] : 0, s = (t == 7) ? rep[i2[k]] : 0, r = 0;
            switch (t) {
                case 0: r = mk_and(a, b); break; case 1: r = mk_and(a ^ 1, b ^ 1) ^ 1; break;
                case 2: r = mk_xor(a, b); break; case 3: r = mk_and(a, b) ^ 1; break;
                case 4: r = mk_and(a ^ 1, b ^ 1); break; case 5: r = mk_xor(a, b) ^ 1; break;
                case 6: r = a ^ 1; break; case 7: r = mk_mux(a, b, s); break;
            }
            rep[g0 + k] = r;
        }
    };
    for (int j = 0; j < O; j++) fold_root(c.out[j]);
    for (int f = 0; f < F; f++) fold_root(c.d[f]);

    // Pass 2: select scheduling order from circuit depth / RF structure
    int nr = (int)raw.size();
    std::vector<int> out_roots, ff_roots;
    out_roots.reserve(O); ff_roots.reserve(F);
    int max_lvl = 0;
    for (int j = 0; j < O; j++) { int id = (rep[c.out[j]] >> 1) - base_g; if (id >= 0) { out_roots.push_back(id); if (lvl[id] > max_lvl) max_lvl = lvl[id]; } }
    for (int f = 0; f < F; f++) { int id = (rep[c.d[f]] >> 1) - base_g; if (id >= 0) { ff_roots.push_back(id); if (lvl[id] > max_lvl) max_lvl = lvl[id]; } }
    int ord_mode = (prefer_raw || max_lvl > 200000) ? 3 : ((max_lvl > 50000) ? 2 : 0);

    std::vector<uint8_t> state(nr, 0);
    std::vector<int> fin_sig(base_g + nr, 0);
    fin_sig[0] = 0;
    for (int i = 0; i < eff_I; i++) fin_sig[1 + i] = i << 1;
    for (int f = 0; f < F; f++) fin_sig[1 + eff_I + f] = (eff_I + f) << 1;
    dag.ops.reserve(nr);
    dag.last_use.reserve(nr);
    int ng = 0;
    auto resolve = [&](int rsig) -> int { return fin_sig[rsig >> 1] ^ (rsig & 1); };
    const RawGate* rp = raw.data();
    const int* lp = lvl.data();
    auto emit_u = [&](int u) {
        const RawGate& rg = rp[u];
        CompOp co{};
        int a = resolve(rg.a), b = resolve(rg.b), out_inv = 0;
        if (rg.op == 0) {
            int ia = a & 1, ib = b & 1, ua = a >> 1, ub = b >> 1;
            if (!ia && !ib) { co.op = OP_AND; co.a = ua; co.b = ub; }
            else if (ia && !ib) { co.op = OP_ANDN; co.a = ua; co.b = ub; }
            else if (!ia && ib) { co.op = OP_ANDN; co.a = ub; co.b = ua; }
            else { co.op = OP_OR; co.a = ua; co.b = ub; out_inv = 1; }
        } else if (rg.op == 2) {
            co.op = OP_XOR; co.a = a >> 1; co.b = b >> 1; out_inv = (a & 1) ^ (b & 1);
        } else {
            int sv = resolve(rg.s); int is = sv & 1, ia = a & 1, ib = b & 1, us = sv >> 1, ua = a >> 1, ub = b >> 1;
            if (is) { std::swap(ua, ub); std::swap(ia, ib); }
            if (ia) { ia = 0; ib ^= 1; out_inv = 1; }
            co.op = OP_MUX; co.s = us; co.a = ua; co.b = ub; co.b_inv = (uint8_t)ib;
        }
        int idx = ng++;
        dag.ops.push_back(co);
        dag.last_use.push_back(-1);
        if (co.a >= gbase_fin) dag.last_use[co.a - gbase_fin] = idx;
        if (co.b >= gbase_fin) dag.last_use[co.b - gbase_fin] = idx;
        if (co.op == OP_MUX && co.s >= gbase_fin) dag.last_use[co.s - gbase_fin] = idx;
        fin_sig[base_g + u] = ((gbase_fin + idx) << 1) | out_inv;
    };
    if (ord_mode == 3) {
        std::vector<int> q; q.reserve(nr);
        auto mk = [&](int u) { if (u >= 0 && !state[u]) { state[u] = 1; q.push_back(u); } };
        for (int r : out_roots) mk(r);
        for (int r : ff_roots) mk(r);
        for (size_t i = 0; i < q.size(); i++) {
            const RawGate& rg = rp[q[i]];
            mk((rg.a >> 1) - base_g); mk((rg.b >> 1) - base_g);
            if (rg.op == 3) mk((rg.s >> 1) - base_g);
        }
        for (int u = 0; u < nr; u++) if (state[u]) emit_u(u);
    } else {
        if (ord_mode == 2) {
            std::sort(out_roots.begin(), out_roots.end(), [&](int x, int y){ return lvl[x] > lvl[y]; });
            std::sort(ff_roots.begin(), ff_roots.end(), [&](int x, int y){ return lvl[x] > lvl[y]; });
        } else {
            std::sort(out_roots.begin(), out_roots.end(), [&](int x, int y){ return lvl[x] < lvl[y]; });
            std::sort(ff_roots.begin(), ff_roots.end(), [&](int x, int y){ return lvl[x] < lvl[y]; });
        }
        auto run_roots = [&](const std::vector<int>& rs) {
            for (int root : rs) {
                if (state[root] == 2) continue;
                dfs.push_back(root);
                while (!dfs.empty()) {
                    int u = dfs.back(); uint8_t st = state[u];
                    if (st == 2) { dfs.pop_back(); continue; }
                    const RawGate& rg = rp[u];
                    if (st == 0) {
                        state[u] = 1;
                        int ch[3], nl[3], nc = 0;
                        int ia = (rg.a >> 1) - base_g; if (ia >= 0 && state[ia] != 2) { ch[nc] = ia; nl[nc] = lp[ia]; nc++; }
                        int ib = (rg.b >> 1) - base_g; if (ib >= 0 && state[ib] != 2) { ch[nc] = ib; nl[nc] = lp[ib]; nc++; }
                        if (rg.op == 3) { int is = (rg.s >> 1) - base_g; if (is >= 0 && state[is] != 2) { ch[nc] = is; nl[nc] = lp[is]; nc++; } }
                        if (nc == 2 && nl[0] > nl[1]) { std::swap(ch[0], ch[1]); std::swap(nl[0], nl[1]); }
                        else if (nc == 3) {
                            if (nl[0] > nl[1]) { std::swap(ch[0], ch[1]); std::swap(nl[0], nl[1]); }
                            if (nl[1] > nl[2]) { std::swap(ch[1], ch[2]); std::swap(nl[1], nl[2]); }
                            if (nl[0] > nl[1]) { std::swap(ch[0], ch[1]); std::swap(nl[0], nl[1]); }
                        }
                        for (int k = 0; k < nc; k++) dfs.push_back(ch[k]);
                        continue;
                    }
                    dfs.pop_back(); state[u] = 2; emit_u(u);
                }
            }
        };
        run_roots(out_roots); run_roots(ff_roots);
    }

    dag.num_gates = ng;
    dag.ff_store_head.assign(ng, -1); dag.out_store_head.assign(ng, -1);
    for (int f = 0; f < F; f++) {
        int rs = rep[c.d[f]];
        if (rs < 2) dag.static_ff_stores.push_back({f, rs});
        else {
            int fs = resolve(rs), id = fs >> 1; uint8_t inv = (uint8_t)(fs & 1);
            if (id < gbase_fin) dag.static_ff_stores.push_back({f, ((id + 1) << 1) | inv});
            else { int gi = id - gbase_fin, e = (int)dag.ff_stores.size(); dag.ff_stores.push_back({f, inv}); dag.ff_store_next.push_back(dag.ff_store_head[gi]); dag.ff_store_head[gi] = e; }
        }
    }
    for (int j = 0; j < O; j++) {
        int rs = rep[c.out[j]];
        if (rs < 2) dag.static_out_stores.push_back({j, rs});
        else {
            int fs = resolve(rs), id = fs >> 1; uint8_t inv = (uint8_t)(fs & 1);
            if (id < gbase_fin) dag.static_out_stores.push_back({j, ((id + 1) << 1) | inv});
            else { int gi = id - gbase_fin, e = (int)dag.out_stores.size(); dag.out_stores.push_back({j, inv}); dag.out_store_next.push_back(dag.out_store_head[gi]); dag.out_store_head[gi] = e; }
        }
    }
    return dag;
}

static void eval_dag_cpp(const OptimizedDAG& dag, __m256i* slots,
                         const __m256i* ff_cur, __m256i* ff_next,
                         const __m256i* pi, __m256i* out_buf) {
    const __m256i ones = _mm256_set1_epi64x(-1), zero = _mm256_setzero_si256();
    const int eff_I = dag.eff_I, F = dag.F, gbase = eff_I + F, ng = dag.num_gates;
    std::vector<int> slot_of(ng, -1), free_slots, lu = dag.last_use;
    int ns = 0;
    for (int i = 0; i < ng; i++) {
        const CompOp& o = dag.ops[i];
        int sl = free_slots.empty() ? ns++ : free_slots.back(); if (!free_slots.empty()) free_slots.pop_back();
        slot_of[i] = sl;
        auto mf = [&](int uid) { if (uid >= gbase) { int gi = uid - gbase; if (lu[gi] == i) { free_slots.push_back(slot_of[gi]); lu[gi] = -2; } } };
        mf(o.a); mf(o.b); if (o.op == OP_MUX) mf(o.s);
        if (lu[i] == -1) free_slots.push_back(sl);
    }
    auto load_id = [&](int id) -> __m256i {
        if (id < eff_I) return pi[id]; if (id < gbase) return ff_cur[id - eff_I]; return slots[slot_of[id - gbase]];
    };
    for (const StoreOp& st : dag.static_ff_stores) {
        if (st.src_sig < 2) ff_next[st.target_idx] = st.src_sig ? ones : zero;
        else { __m256i v = load_id((st.src_sig >> 1) - 1); ff_next[st.target_idx] = (st.src_sig & 1) ? _mm256_xor_si256(v, ones) : v; }
    }
    for (const StoreOp& st : dag.static_out_stores) {
        if (st.src_sig < 2) out_buf[st.target_idx] = st.src_sig ? ones : zero;
        else { __m256i v = load_id((st.src_sig >> 1) - 1); out_buf[st.target_idx] = (st.src_sig & 1) ? _mm256_xor_si256(v, ones) : v; }
    }
    for (int i = 0; i < ng; i++) {
        const CompOp& o = dag.ops[i]; __m256i a = load_id(o.a), b = load_id(o.b), r;
        switch (o.op) {
            case OP_AND: r = _mm256_and_si256(a, b); break; case OP_ANDN: r = _mm256_andnot_si256(a, b); break;
            case OP_OR: r = _mm256_or_si256(a, b); break; case OP_XOR: r = _mm256_xor_si256(a, b); break;
            case OP_MUX: { __m256i s = load_id(o.s); __m256i t1 = o.b_inv ? _mm256_andnot_si256(b, s) : _mm256_and_si256(s, b); r = _mm256_or_si256(t1, _mm256_andnot_si256(s, a)); break; }
            default: r = zero; break;
        }
        slots[slot_of[i]] = r;
        for (int e = dag.ff_store_head[i]; e != -1; e = dag.ff_store_next[e]) { auto [f, inv] = dag.ff_stores[e]; ff_next[f] = inv ? _mm256_xor_si256(r, ones) : r; }
        for (int e = dag.out_store_head[i]; e != -1; e = dag.out_store_next[e]) { auto [oi, inv] = dag.out_stores[e]; out_buf[oi] = inv ? _mm256_xor_si256(r, ones) : r; }
    }
}

#ifdef _WIN32
using JitFn = void (*)(__m256i*, const __m256i*, __m256i*, const __m256i*, __m256i*);
struct Asm {
    uint8_t* base = nullptr; uint8_t* p = nullptr;
    Asm(size_t cap) { base = (uint8_t*)VirtualAlloc(nullptr, cap, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE); p = base; }
    ~Asm() { if (base) VirtualFree(base, 0, MEM_RELEASE); }
    void* release(size_t& sz) { sz = (size_t)(p - base); void* m = base; base = p = nullptr; return m; }
    inline void u8(uint8_t x) { *p++ = x; } inline void u32(uint32_t x) { memcpy(p, &x, 4); p += 4; }
    inline void vex(int reg, int vvvv, int rm_base, int L = 1, int pp = 1) {
        int R = (~(reg >> 3)) & 1, B = (~(rm_base >> 3)) & 1, v = (~vvvv) & 15;
        if (B) { *p++ = 0xC5; *p++ = (uint8_t)((R << 7) | (v << 3) | (L << 2) | pp); }
        else { *p++ = 0xC4; *p++ = (uint8_t)((R << 7) | 0x41); *p++ = (uint8_t)((v << 3) | (L << 2) | pp); }
    }
    inline void modrm_rr(int reg, int rm) { *p++ = (uint8_t)(0xC0 | ((reg & 7) << 3) | (rm & 7)); }
    inline void modrm_mem(int reg, int base, int32_t disp) {
        if (disp == 0) *p++ = (uint8_t)(((reg & 7) << 3) | (base & 7));
        else if (disp >= -128 && disp <= 127) { *p++ = (uint8_t)(0x40 | ((reg & 7) << 3) | (base & 7)); *p++ = (uint8_t)(int8_t)disp; }
        else { *p++ = (uint8_t)(0x80 | ((reg & 7) << 3) | (base & 7)); u32((uint32_t)disp); }
    }
    inline void alu_rrr(uint8_t op, int d, int s1, int s2) { vex(d, s1, s2); *p++ = op; modrm_rr(d, s2); }
    inline void alu_rrm(uint8_t op, int d, int s1, int base, int32_t disp) { vex(d, s1, base); *p++ = op; modrm_mem(d, base, disp); }
    inline void vmovdqa_rm(int d, int base, int32_t disp) { vex(d, 0, base); *p++ = 0x6F; modrm_mem(d, base, disp); }
    inline void vmovdqa_mr(int base, int32_t disp, int s) { vex(s, 0, base); *p++ = 0x7F; modrm_mem(s, base, disp); }
    inline void vpxor_rr(int d, int s1, int s2) { alu_rrr(0xEF, d, s1, s2); }
    inline void vpcmpeqd_allones(int d) { vex(d, d, d); *p++ = 0x76; modrm_rr(d, d); }
    inline void save_xmm_rsp(int xmm, int32_t disp) { vex(xmm, 0, 4, 0, 2); *p++ = 0x7F; *p++ = (uint8_t)(0x80 | ((xmm & 7) << 3) | 4); *p++ = 0x24; u32((uint32_t)disp); }
    inline void load_xmm_rsp(int xmm, int32_t disp) { vex(xmm, 0, 4, 0, 2); *p++ = 0x6F; *p++ = (uint8_t)(0x80 | ((xmm & 7) << 3) | 4); *p++ = 0x24; u32((uint32_t)disp); }
};
struct JitCode {
    void* mem = nullptr; size_t size = 0; int num_slots = 0; JitFn fn = nullptr;
    ~JitCode() { if (mem) VirtualFree(mem, 0, MEM_RELEASE); }
    JitCode() = default; JitCode(const JitCode&) = delete; JitCode& operator=(const JitCode&) = delete;
    JitCode(JitCode&& o) noexcept : mem(o.mem), size(o.size), num_slots(o.num_slots), fn(o.fn) { o.mem = nullptr; o.size = 0; o.num_slots = 0; o.fn = nullptr; }
    JitCode& operator=(JitCode&& o) noexcept { if (this != &o) { if (mem) VirtualFree(mem, 0, MEM_RELEASE); mem = o.mem; size = o.size; num_slots = o.num_slots; fn = o.fn; o.mem = nullptr; o.size = 0; o.num_slots = 0; o.fn = nullptr; } return *this; }
};

static JitCode compile_dag_jit(const OptimizedDAG& dag) {
    JitCode jc; const int ng = dag.num_gates, eff_I = dag.eff_I, F = dag.F, gbase = eff_I + F;
    Asm a((size_t)ng * 48 + (size_t)(F + dag.O + 64) * 32 + 4096); if (!a.base) return jc;
    a.u8(0x53); a.u8(0x56); a.u8(0x57); a.u8(0x48); a.u8(0x81); a.u8(0xEC); a.u32(0xC0);
    for (int r = 6; r < 16; r++) a.save_xmm_rsp(r, 0x20 + (r - 6) * 16);
    a.u8(0x48); a.u8(0x89); a.u8(0xCB);
    a.u8(0x48); a.u8(0x89); a.u8(0xD6);
    a.u8(0x4C); a.u8(0x89); a.u8(0xC7);
    a.u8(0x4D); a.u8(0x89); a.u8(0xCA);
    a.u8(0x48); a.u8(0x8B); a.u8(0x84); a.u8(0x24); a.u32(0x100);
    const int R_SLOTS = 3, R_FFCUR = 6, R_FFNXT = 7, R_PI = 10, R_OUT = 0;
    const int Y_T0 = 14, Y_T1 = 15, NREG = 14;
    a.vpxor_rr(Y_T0, Y_T0, Y_T0); a.vpcmpeqd_allones(Y_T1);
    auto addr_of = [&](int id, int& base_reg, int32_t& disp) {
        if (id < eff_I) { base_reg = R_PI; disp = id * 32; }
        else { base_reg = R_FFCUR; disp = (id - eff_I) * 32; }
    };
    std::vector<int> next_op_use((size_t)ng * 3), last_seen(ng, -1);
    const CompOp* ops_p = dag.ops.data();
    for (int i = ng - 1; i >= 0; i--) {
        const CompOp& o = ops_p[i];
        int ga = o.a - gbase, gb = o.b - gbase, gs = (o.op == OP_MUX) ? (o.s - gbase) : -1;
        next_op_use[(size_t)i * 3]     = (ga >= 0) ? last_seen[ga] : -1;
        next_op_use[(size_t)i * 3 + 1] = (gb >= 0) ? last_seen[gb] : -1;
        next_op_use[(size_t)i * 3 + 2] = (gs >= 0) ? last_seen[gs] : -1;
        if (ga >= 0) last_seen[ga] = i;
        if (gb >= 0) last_seen[gb] = i;
        if (gs >= 0) last_seen[gs] = i;
    }
    std::vector<int8_t> reg_of_gate(ng, -1);
    std::vector<int> slot_of_gate(ng, -1), free_slots; free_slots.reserve(4096);
    int gate_in_reg[NREG], next_use_in_reg[NREG], reg_dirty[NREG];
    for (int r = 0; r < NREG; r++) { gate_in_reg[r] = -1; next_use_in_reg[r] = -1; reg_dirty[r] = 0; }
    int next_slot = 0;
    auto get_slot = [&](int gi) -> int {
        int sl = slot_of_gate[gi]; if (sl != -1) return sl;
        sl = free_slots.empty() ? next_slot++ : free_slots.back(); if (!free_slots.empty()) free_slots.pop_back();
        slot_of_gate[gi] = sl; return sl;
    };
    auto spill_reg = [&](int r) {
        int gi = gate_in_reg[r]; if (gi == -1) return;
        if (reg_dirty[r] && next_use_in_reg[r] != -1) { a.vmovdqa_mr(R_SLOTS, get_slot(gi) * 32, r); reg_dirty[r] = 0; }
        reg_of_gate[gi] = -1; gate_in_reg[r] = -1; next_use_in_reg[r] = -1;
    };
    auto alloc_reg = [&](int p0, int p1, int p2) -> int {
        for (int r = 0; r < NREG; r++) if (gate_in_reg[r] == -1) return r;
        int best_r = -1, best_nu = -2;
        for (int r = 0; r < NREG; r++) {
            int g = gate_in_reg[r]; if (g == p0 || g == p1 || g == p2) continue;
            if (next_use_in_reg[r] == -1) { best_r = r; break; }
            if (next_use_in_reg[r] > best_nu) { best_nu = next_use_in_reg[r]; best_r = r; }
        }
        spill_reg(best_r); return best_r;
    };
    auto emit_static = [&](const std::vector<StoreOp>& st, int dst_base) {
        for (const StoreOp& s : st) {
            int32_t dd = s.target_idx * 32;
            if (s.src_sig < 2) a.vmovdqa_mr(dst_base, dd, s.src_sig ? Y_T1 : Y_T0);
            else {
                int br; int32_t sd; addr_of((s.src_sig >> 1) - 1, br, sd);
                if (s.src_sig & 1) a.alu_rrm(0xEF, 0, Y_T1, br, sd); else a.vmovdqa_rm(0, br, sd);
                a.vmovdqa_mr(dst_base, dd, 0);
            }
        }
    };
    emit_static(dag.static_ff_stores, R_FFNXT); emit_static(dag.static_out_stores, R_OUT);
    const int* ff_head = dag.ff_store_head.data();
    const int* out_head = dag.out_store_head.data();
    const int* lu_p = dag.last_use.data();
    for (int i = 0; i < ng; i++) {
        const CompOp& o = ops_p[i];
        int ga = (o.a >= gbase) ? (o.a - gbase) : -1, gb = (o.b >= gbase) ? (o.b - gbase) : -1, gs = (o.op == OP_MUX && o.s >= gbase) ? (o.s - gbase) : -1;
        bool is_mux = (o.op == OP_MUX);
        int rd;
        if (!is_mux && ga >= 0 && reg_of_gate[ga] != -1 && next_op_use[(size_t)i * 3] == -1 && ga != gb) {
            rd = reg_of_gate[ga];
            uint8_t opc = (o.op == OP_AND) ? 0xDB : (o.op == OP_ANDN ? 0xDF : (o.op == OP_OR ? 0xEB : 0xEF));
            if (gb >= 0 && reg_of_gate[gb] != -1) a.alu_rrr(opc, rd, rd, reg_of_gate[gb]);
            else { int br; int32_t d; if (gb >= 0) { br = R_SLOTS; d = slot_of_gate[gb] * 32; } else addr_of(o.b, br, d); a.alu_rrm(opc, rd, rd, br, d); }
            reg_of_gate[ga] = -1; gate_in_reg[rd] = -1; if (slot_of_gate[ga] != -1) { free_slots.push_back(slot_of_gate[ga]); slot_of_gate[ga] = -1; }
        } else if (!is_mux && gb >= 0 && reg_of_gate[gb] != -1 && next_op_use[(size_t)i * 3 + 1] == -1 && ga != gb) {
            rd = reg_of_gate[gb];
            if (o.op != OP_ANDN) {
                uint8_t opc = (o.op == OP_AND) ? 0xDB : (o.op == OP_OR ? 0xEB : 0xEF);
                if (ga >= 0 && reg_of_gate[ga] != -1) a.alu_rrr(opc, rd, rd, reg_of_gate[ga]);
                else { int br; int32_t d; if (ga >= 0) { br = R_SLOTS; d = slot_of_gate[ga] * 32; } else addr_of(o.a, br, d); a.alu_rrm(opc, rd, rd, br, d); }
            } else {
                if (ga >= 0 && reg_of_gate[ga] != -1) a.alu_rrr(0xDF, rd, reg_of_gate[ga], rd);
                else { int br; int32_t d; if (ga >= 0) { br = R_SLOTS; d = slot_of_gate[ga] * 32; } else addr_of(o.a, br, d); a.vmovdqa_rm(Y_T0, br, d); a.alu_rrr(0xDF, rd, Y_T0, rd); }
            }
            reg_of_gate[gb] = -1; gate_in_reg[rd] = -1; if (slot_of_gate[gb] != -1) { free_slots.push_back(slot_of_gate[gb]); slot_of_gate[gb] = -1; }
        } else {
            if (!is_mux) {
                int r_op1; bool op1_is_b = false;
                if (ga >= 0 && reg_of_gate[ga] != -1) r_op1 = reg_of_gate[ga];
                else if (gb >= 0 && reg_of_gate[gb] != -1 && o.op != OP_ANDN) { r_op1 = reg_of_gate[gb]; op1_is_b = true; }
                else {
                    int br; int32_t d; if (ga >= 0) { br = R_SLOTS; d = slot_of_gate[ga] * 32; } else addr_of(o.a, br, d);
                    a.vmovdqa_rm(Y_T0, br, d); r_op1 = Y_T0;
                }
                int oid = op1_is_b ? o.a : o.b, og = op1_is_b ? ga : gb;
                rd = alloc_reg(ga, gb, -1);
                uint8_t opc = (o.op == OP_AND) ? 0xDB : (o.op == OP_ANDN ? 0xDF : (o.op == OP_OR ? 0xEB : 0xEF));
                if (og >= 0 && reg_of_gate[og] != -1) a.alu_rrr(opc, rd, r_op1, reg_of_gate[og]);
                else { int br; int32_t d; if (og >= 0) { br = R_SLOTS; d = slot_of_gate[og] * 32; } else addr_of(oid, br, d); a.alu_rrm(opc, rd, r_op1, br, d); }
            } else {
                int r_use_s;
                if (gs >= 0 && reg_of_gate[gs] != -1) r_use_s = reg_of_gate[gs];
                else {
                    int br; int32_t d; if (gs >= 0) { br = R_SLOTS; d = slot_of_gate[gs] * 32; } else addr_of(o.s, br, d);
                    a.vmovdqa_rm(Y_T1, br, d); r_use_s = Y_T1;
                }
                int rb = (gb >= 0 && reg_of_gate[gb] != -1) ? reg_of_gate[gb] : -1;
                if (rb == -1) { int br; int32_t d; if (gb >= 0) { br = R_SLOTS; d = slot_of_gate[gb] * 32; } else addr_of(o.b, br, d); if (o.b_inv) { a.vmovdqa_rm(Y_T0, br, d); a.alu_rrr(0xDF, Y_T0, Y_T0, r_use_s); } else a.alu_rrm(0xDB, Y_T0, r_use_s, br, d); }
                else { if (o.b_inv) a.alu_rrr(0xDF, Y_T0, rb, r_use_s); else a.alu_rrr(0xDB, Y_T0, r_use_s, rb); }
                if (ga >= 0 && reg_of_gate[ga] != -1 && next_op_use[(size_t)i * 3] == -1 && ga != gb && ga != gs) {
                    rd = reg_of_gate[ga];
                    a.alu_rrr(0xDF, rd, r_use_s, rd);
                    reg_of_gate[ga] = -1; gate_in_reg[rd] = -1; if (slot_of_gate[ga] != -1) { free_slots.push_back(slot_of_gate[ga]); slot_of_gate[ga] = -1; }
                } else {
                    rd = alloc_reg(ga, gb, gs);
                    if (ga >= 0 && reg_of_gate[ga] != -1) a.alu_rrr(0xDF, rd, r_use_s, reg_of_gate[ga]);
                    else { int br; int32_t d; if (ga >= 0) { br = R_SLOTS; d = slot_of_gate[ga] * 32; } else addr_of(o.a, br, d); a.alu_rrm(0xDF, rd, r_use_s, br, d); }
                }
                a.alu_rrr(0xEB, rd, rd, Y_T0);
            }
        }
        auto upd = [&](int g, int nu) { if (g < 0) return; if (nu == -1) { if (reg_of_gate[g] != -1) { int r = reg_of_gate[g]; reg_of_gate[g] = -1; gate_in_reg[r] = -1; next_use_in_reg[r] = -1; reg_dirty[r] = 0; } if (slot_of_gate[g] != -1) { free_slots.push_back(slot_of_gate[g]); slot_of_gate[g] = -1; } } else if (reg_of_gate[g] != -1) next_use_in_reg[reg_of_gate[g]] = nu; };
        upd(ga, next_op_use[(size_t)i * 3]); if (gb != ga) upd(gb, next_op_use[(size_t)i * 3 + 1]); if (is_mux && gs != ga && gs != gb) upd(gs, next_op_use[(size_t)i * 3 + 2]);
        for (int e = ff_head[i]; e != -1; e = dag.ff_store_next[e]) { auto [f, inv] = dag.ff_stores[e]; if (inv) { a.vpcmpeqd_allones(Y_T0); a.vpxor_rr(Y_T0, rd, Y_T0); a.vmovdqa_mr(R_FFNXT, f * 32, Y_T0); } else a.vmovdqa_mr(R_FFNXT, f * 32, rd); }
        for (int e = out_head[i]; e != -1; e = dag.out_store_next[e]) { auto [oi, inv] = dag.out_stores[e]; if (inv) { a.vpcmpeqd_allones(Y_T0); a.vpxor_rr(Y_T0, rd, Y_T0); a.vmovdqa_mr(R_OUT, oi * 32, Y_T0); } else a.vmovdqa_mr(R_OUT, oi * 32, rd); }
        if (lu_p[i] != -1) { reg_of_gate[i] = (int8_t)rd; gate_in_reg[rd] = i; next_use_in_reg[rd] = lu_p[i]; reg_dirty[rd] = 1; }
    }
    for (int r = 6; r < 16; r++) a.load_xmm_rsp(r, 0x20 + (r - 6) * 16);
    a.u8(0xC5); a.u8(0xF8); a.u8(0x77);
    a.u8(0x48); a.u8(0x81); a.u8(0xC4); a.u32(0xC0);
    a.u8(0x5F); a.u8(0x5E); a.u8(0x5B); a.u8(0xC3);
    size_t sz = 0; void* mem = a.release(sz);
    if (mem) { DWORD op; VirtualProtect(mem, sz, PAGE_EXECUTE_READ, &op); FlushInstructionCache(GetCurrentProcess(), mem, sz); jc.mem = mem; jc.size = sz; jc.num_slots = std::max(16, next_slot); jc.fn = reinterpret_cast<JitFn>(mem); }
    return jc;
}
#endif

// ============================================================================
// Fast 1-Stage Read-Port RF Recognizer (flat diff_cnt + DFS + AVX2 transpose!)
// ============================================================================
struct RF1Plan {
    bool valid = false;
    int orig_I = 0, F = 0, O = 0, base_ff = 0, R = 0, W = 0, B = 0, keep_depth = 7;
    struct ReadPort { std::vector<int> sel_sig; };
    struct ReadGroup { int port_idx, depth, base_reg, addr_mask; std::vector<std::pair<int, int>> bits; };
    std::vector<ReadPort> rports;
    std::vector<ReadGroup> rgroups;
    Circuit sub_c;
};

static RF1Plan detect_rf1(const Circuit& c, int keep_depth = 7) {
    RF1Plan plan;
    const int I = c.I, F = c.F, G = c.G, O = c.O;
    if (I > 64 || F < 64 || G < 1000) return plan;
    const int ff0 = I + 2, g0 = I + F + 2;

    std::vector<int> diff_cnt(std::min(F, 65), 0);
    int mux_ff_cnt = 0;
    for (int k = 0; k < G; k++) if (c.type[k] == 7) {
        int a = c.in1[k], b = c.in2[k];
        if (a >= ff0 && a < g0 && b >= ff0 && b < g0) {
            int d = b - a; if (d >= 4 && d <= 64 && d < (int)diff_cnt.size()) { diff_cnt[d]++; mux_ff_cnt++; }
        }
    }
    if (mux_ff_cnt < 1024) return plan;
    int W = 0, best = 0;
    for (int d = 4; d < (int)diff_cnt.size(); d++) if (diff_cnt[d] > best) { best = diff_cnt[d]; W = d; }
    if (best < 1024) return plan;
    int min_f = F, max_f = -1;
    for (int k = 0; k < G; k++) if (c.type[k] == 7 && c.in1[k] >= ff0 && c.in1[k] < g0 && c.in2[k] == c.in1[k] + W) {
        min_f = std::min(min_f, c.in1[k] - ff0); max_f = std::max(max_f, c.in2[k] - ff0);
    }
    int nff = max_f - min_f + 1;
    if (nff <= 0 || (nff % W) != 0) return plan;
    int R = nff / W;
    if (R < 8 || (R & (R - 1)) != 0 || R > 4096) return plan;
    int B = 0; while ((1 << B) < R) B++;
    if (keep_depth >= B) keep_depth = B - 1;

    std::vector<int> t_depth(G, 0), t_base(G, -1), t_bit(G, -1), t_sel_id(G, -1), t_port(G, -1);
    struct SelNode { int prev; int sig; };
    std::vector<SelNode> snodes; snodes.reserve(16384);
    FlatU64Map smap; smap.init(16384);
    auto intern_sel = [&](int prev, int sig) -> int {
        uint64_t key = ((uint64_t)(uint32_t)(prev + 1) << 32) | (uint32_t)sig;
        int f = smap.find(key); if (f != -1) return f;
        int id = (int)snodes.size(); snodes.push_back({prev, sig}); smap.insert(key, id); return id;
    };
    std::vector<uint8_t> vis(G, 0);
    std::vector<int> dfs; dfs.reserve(G + 64);
    std::vector<int> roots; roots.reserve(4096);
    for (int k0 = 0; k0 < G; k0++) if (c.type[k0] == 7 && c.in0[k0] >= 2 && c.in0[k0] < g0 && !vis[k0]) {
        dfs.push_back(k0);
        while (!dfs.empty()) {
            int k = dfs.back();
            if (vis[k] == 2) { dfs.pop_back(); continue; }
            int s = c.in0[k], a = c.in1[k], b = c.in2[k];
            if (vis[k] == 0) {
                vis[k] = 1;
                if (c.type[k] == 7 && s >= 2 && s < g0) {
                    if (a >= g0 && c.type[a - g0] == 7 && vis[a - g0] == 0) dfs.push_back(a - g0);
                    if (b >= g0 && c.type[b - g0] == 7 && vis[b - g0] == 0) dfs.push_back(b - g0);
                }
                continue;
            }
            dfs.pop_back(); vis[k] = 2;
            if (c.type[k] != 7 || s < 2 || s >= g0) continue;
            if (a >= ff0 && a < g0 && b >= ff0 && b < g0 && b == a + W) {
                int fa = a - ff0 - min_f;
                if (fa >= 0 && fa < R * W) {
                    int r = fa / W, bit = fa % W;
                    if ((r & 1) == 0) { t_depth[k] = 1; t_base[k] = r; t_bit[k] = bit; t_sel_id[k] = intern_sel(-1, s); }
                }
            } else if (a >= g0 && b >= g0) {
                int ga = a - g0, gb = b - g0, d = t_depth[ga];
                if (d >= 1 && d < B && t_depth[gb] == d && t_bit[ga] == t_bit[gb] && t_sel_id[ga] == t_sel_id[gb]
                    && t_base[gb] == t_base[ga] + (1 << d) && (t_base[ga] & ((1 << (d + 1)) - 1)) == 0) {
                    t_depth[k] = d + 1; t_base[k] = t_base[ga]; t_bit[k] = t_bit[ga]; t_sel_id[k] = intern_sel(t_sel_id[ga], s);
                    if (d + 1 == B) roots.push_back(k);
                }
            }
        }
    }
    if ((int)roots.size() < 64) return plan;
    FlatU64Map rport_map; rport_map.init(256);
    for (int k : roots) {
        uint64_t sid = (uint64_t)(uint32_t)t_sel_id[k] + 1;
        int p = rport_map.find(sid);
        if (p == -1) {
            p = (int)plan.rports.size(); rport_map.insert(sid, p);
            RF1Plan::ReadPort rp; rp.sel_sig.resize(B);
            int cur = t_sel_id[k];
            for (int lv = B - 1; lv >= 0; lv--) { rp.sel_sig[lv] = snodes[cur].sig; cur = snodes[cur].prev; }
            plan.rports.push_back(std::move(rp));
        }
        t_port[k] = p;
    }
    std::vector<uint8_t> in_rp(G, 0);
    std::vector<int> qrp = roots;
    for (size_t i = 0; i < qrp.size(); i++) {
        int k = qrp[i]; if (in_rp[k]) continue; in_rp[k] = 1;
        if (t_depth[k] > 1) {
            int ga = c.in1[k] - g0, gb = c.in2[k] - g0;
            if (t_port[ga] == -1) t_port[ga] = t_port[k];
            if (t_port[gb] == -1) t_port[gb] = t_port[k];
            if (!in_rp[ga]) qrp.push_back(ga);
            if (!in_rp[gb]) qrp.push_back(gb);
        }
    }
    std::vector<uint8_t> rp_ext_ref(G, 0);
    for (int k = 0; k < G; k++) if (!in_rp[k]) {
        int t = c.type[k];
        if (c.in0[k] >= g0 && in_rp[c.in0[k] - g0]) rp_ext_ref[c.in0[k] - g0] = 1;
        if (t != 6 && c.in1[k] >= g0 && in_rp[c.in1[k] - g0]) rp_ext_ref[c.in1[k] - g0] = 1;
        if (t == 7 && c.in2[k] >= g0 && in_rp[c.in2[k] - g0]) rp_ext_ref[c.in2[k] - g0] = 1;
    }
    for (int s : c.out) if (s >= g0 && in_rp[s - g0]) rp_ext_ref[s - g0] = 1;
    for (int f = 0; f < F; f++) if (c.d[f] >= g0 && in_rp[c.d[f] - g0]) rp_ext_ref[c.d[f] - g0] = 1;

    std::vector<int> rp_to_pi(G, -1);
    std::vector<uint8_t> keep_rp(G, 0);
    int n_extra = 0;
    std::map<std::tuple<int, int, int>, int> rg_idx;
    for (int k = 0; k < G; k++) if (in_rp[k] && rp_ext_ref[k]) {
        if (t_depth[k] > keep_depth) {
            auto key = std::make_tuple(t_port[k], t_depth[k], t_base[k]);
            auto it = rg_idx.find(key); int gi;
            if (it == rg_idx.end()) { gi = (int)plan.rgroups.size(); rg_idx[key] = gi; plan.rgroups.push_back({t_port[k], t_depth[k], t_base[k], (1 << t_depth[k]) - 1, {}}); }
            else gi = it->second;
            int pi_idx = I + n_extra++;
            plan.rgroups[gi].bits.push_back({t_bit[k], pi_idx});
            rp_to_pi[k] = pi_idx;
        } else keep_rp[k] = 1;
    }
    std::vector<int> qk;
    for (int k = 0; k < G; k++) if (keep_rp[k]) qk.push_back(k);
    for (size_t i = 0; i < qk.size(); i++) {
        int g = qk[i];
        if (t_depth[g] > 1) {
            int ga = c.in1[g] - g0, gb = c.in2[g] - g0;
            if (!keep_rp[ga]) { keep_rp[ga] = 1; qk.push_back(ga); }
            if (!keep_rp[gb]) { keep_rp[gb] = 1; qk.push_back(gb); }
        }
    }
    std::vector<int> g_new(G, -1); int GN = 0;
    for (int k = 0; k < G; k++) if (!in_rp[k] || keep_rp[k]) g_new[k] = GN++;
    const int I_new = I + n_extra, ff0_n = I_new + 2, g0_n = I_new + F + 2;
    auto map_s = [&](int s) -> int {
        if (s < 2 + I) return s;
        if (s < g0) return ff0_n + (s - ff0);
        int g = s - g0; if (rp_to_pi[g] != -1) return 2 + rp_to_pi[g];
        return g0_n + g_new[g];
    };
    Circuit sc; sc.I = I_new; sc.F = F; sc.G = GN; sc.O = O; sc.M = c.M; sc.T = c.T; sc.seed = c.seed;
    sc.d.resize(F); sc.out.resize(O); sc.type.resize(GN); sc.in0.assign(GN, -1); sc.in1.assign(GN, -1); sc.in2.assign(GN, -1);
    for (int k = 0; k < G; k++) if (g_new[k] >= 0) {
        int nk = g_new[k], t = c.type[k]; sc.type[nk] = (uint8_t)t;
        sc.in0[nk] = map_s(c.in0[k]); if (t != 6) sc.in1[nk] = map_s(c.in1[k]); if (t == 7) sc.in2[nk] = map_s(c.in2[k]);
    }
    for (int f = 0; f < F; f++) sc.d[f] = map_s(c.d[f]);
    for (int j = 0; j < O; j++) sc.out[j] = map_s(c.out[j]);
    plan.valid = true; plan.orig_I = I; plan.F = F; plan.O = O;
    plan.base_ff = min_f; plan.R = R; plan.W = W; plan.B = B; plan.keep_depth = keep_depth;
    plan.sub_c = std::move(sc); return plan;
}

static inline void accumulate_digests_256_branchless(__m256i* h_vec, const __m256i* out_buf, const uint64_t* mix_row, int O, const __m256i mask4[16]) {
    for (int j = 0; j < O; j++) {
        alignas(32) uint8_t bytes[32]; _mm256_storeu_si256(reinterpret_cast<__m256i*>(bytes), out_buf[j]);
        const __m256i mv = _mm256_set1_epi64x((long long)mix_row[j]);
        for (int b = 0; b < 32; b++) { uint8_t v = bytes[b]; h_vec[b * 2] = _mm256_xor_si256(h_vec[b * 2], _mm256_and_si256(mv, mask4[v & 15])); h_vec[b * 2 + 1] = _mm256_xor_si256(h_vec[b * 2 + 1], _mm256_and_si256(mv, mask4[v >> 4])); }
    }
}

static std::vector<uint64_t> simulate_rf1(const Circuit& c, const RF1Plan& plan) {
    const int I = plan.orig_I, F = plan.F, O = plan.O, M = c.M, T = c.T;
    const int R = plan.R, W = plan.W, B = plan.B, base_ff = plan.base_ff;
    OptimizedDAG dag = build_dag_fast(plan.sub_c, plan.sub_c.I, true);
#ifdef _WIN32
    JitCode jc; if ((int64_t)M * T >= 64 && dag.num_gates > 0) jc = compile_dag_jit(dag);
    JitFn jfn = jc.fn;
#else
    void* jfn = nullptr;
#endif
    std::vector<uint64_t> result(M, 0), mix_tbl((size_t)T * O);
    for (int t = 0; t < T; t++) { uint64_t b = (uint64_t)t * O; for (int j = 0; j < O; j++) mix_tbl[b + j] = mix64(b + j); }
    alignas(32) __m256i mask4[16];
    for (int v = 0; v < 16; v++) mask4[v] = _mm256_set_epi64x((v&8)?-1LL:0LL, (v&4)?-1LL:0LL, (v&2)?-1LL:0LL, (v&1)?-1LL:0LL);

    struct SigSrc { bool is_pi; int idx; };
    const int n_rp = (int)plan.rports.size();
    std::vector<SigSrc> rp_sels_flat((size_t)n_rp * B);
    for (int p = 0; p < n_rp; p++) for (int k = 0; k < B; k++) {
        int s = plan.rports[p].sel_sig[k];
        rp_sels_flat[(size_t)p * B + k] = (s >= 2 && s < 2 + I) ? SigSrc{true, s - 2} : SigSrc{false, s - (I + 2)};
    }
    const int n_rg = (int)plan.rgroups.size();
    struct FlatRG { int port_idx, base_reg, addr_mask, bit_off, n_bits; };
    std::vector<FlatRG> frg(n_rg);
    std::vector<std::pair<int, int>> rg_bits_flat;
    for (int gi = 0; gi < n_rg; gi++) {
        const auto& rg = plan.rgroups[gi]; int off = (int)rg_bits_flat.size();
        for (auto bp : rg.bits) rg_bits_flat.push_back(bp);
        frg[gi] = {rg.port_idx, rg.base_reg, rg.addr_mask, off, (int)rg.bits.size()};
    }

    alignas(64) uint64_t spread8[256];
    for (int v = 0; v < 256; v++) { uint64_t w = 0; for (int b = 0; b < 8; b++) if (v & (1 << b)) w |= (1ULL << (b * 8)); spread8[v] = w; }

    const int nblocks = (M + 255) / 256, nthreads = std::min(nblocks, omp_get_max_threads());
    const size_t alloc_slots =
#ifdef _WIN32
        jfn ? (size_t)std::max(16, jc.num_slots + 16) : (size_t)std::max(16, dag.num_gates + 16);
#else
        (size_t)std::max(16, dag.num_gates + 16);
#endif
    const size_t n_ff = (size_t)std::max(1, F), n_pi = (size_t)std::max(1, plan.sub_c.I), n_out = (size_t)std::max(1, O);

    #pragma omp parallel num_threads(nthreads) if(nthreads > 1)
    {
        __m256i* slots = (__m256i*)_aligned_malloc(alloc_slots * 32, 32);
        __m256i* ff_cur = (__m256i*)_aligned_malloc(n_ff * 32, 32);
        __m256i* ff_next = (__m256i*)_aligned_malloc(n_ff * 32, 32);
        __m256i* pi_buf = (__m256i*)_aligned_malloc(n_pi * 32, 32);
        __m256i* out_buf = (__m256i*)_aligned_malloc(n_out * 32, 32);
        uint16_t* rf16_all = (W <= 16) ? (uint16_t*)_aligned_malloc((size_t)4 * 64 * R * 2, 32) : nullptr;
        uint32_t* rf32_all = (W > 16 && W <= 32) ? (uint32_t*)_aligned_malloc((size_t)4 * 64 * R * 4, 32) : nullptr;
        uint64_t* rf64_all = (W > 32) ? (uint64_t*)_aligned_malloc((size_t)4 * 64 * R * 8, 32) : nullptr;
        uint8_t* raddr8 = (B <= 8) ? (uint8_t*)_aligned_malloc((size_t)std::max(1, n_rp) * 256, 32) : nullptr;
        uint16_t* raddr16 = (B > 8) ? (uint16_t*)_aligned_malloc((size_t)std::max(1, n_rp) * 64 * 2, 32) : nullptr;
        alignas(32) __m256i h_vec[64]; alignas(32) uint64_t rng_state[256];

        #pragma omp for schedule(static)
        for (int blk = 0; blk < nblocks; blk++) {
            int m0 = blk * 256, cnt = std::min(256, M - m0);
            for (int k = 0; k < 256; k++) rng_state[k] = mix64(c.seed ^ (uint64_t)(m0 + (k < cnt ? k : 0)));
            memset(ff_cur, 0, n_ff * 32); memset(h_vec, 0, sizeof(h_vec));
            for (int t = 0; t < T; t++) {
                if (I > 0) {
                    alignas(32) uint64_t raw[4][64];
                    for (int l = 0; l < 4; l++) { uint64_t* dst = raw[l], *st = rng_state + l * 64; for (int k = 0; k < 64; k++) dst[k] = splitmix64_next(&st[k]); transpose64x64_fixed(dst); }
                    for (int i = 0; i < I; i++) pi_buf[i] = _mm256_set_epi64x((long long)raw[3][i], (long long)raw[2][i], (long long)raw[1][i], (long long)raw[0][i]);
                }
                if (n_rg > 0 && t > 0) {
                    const __m256i zero = _mm256_setzero_si256();
                    alignas(32) __m256i tr[64];
                    if (rf16_all) {
                        for (int r0 = 0; r0 < R; r0 += 4) {
                            int nr = std::min(4, R - r0);
                            if (nr * 16 < 64 || W < 16) for (int k = 0; k < 64; k++) tr[k] = zero;
                            for (int ri = 0; ri < nr; ri++) for (int b = 0; b < W; b++) tr[ri * 16 + b] = ff_cur[base_ff + (r0 + ri) * W + b];
                            transpose64x64_avx2(tr);
                            for (int s = 0; s < 64; s++) {
                                alignas(32) uint64_t q4[4]; _mm256_store_si256(reinterpret_cast<__m256i*>(q4), tr[s]);
                                for (int l = 0; l < 4; l++) { uint16_t* dst = rf16_all + ((size_t)l * 64 + s) * R + r0; uint64_t w = q4[l]; for (int ri = 0; ri < nr; ri++) dst[ri] = (uint16_t)(w >> (ri * 16)); }
                            }
                        }
                    } else if (rf32_all) {
                        for (int r0 = 0; r0 < R; r0 += 2) {
                            int nr = std::min(2, R - r0);
                            if (nr < 2 || W < 32) for (int k = 0; k < 64; k++) tr[k] = zero;
                            for (int ri = 0; ri < nr; ri++) for (int b = 0; b < W; b++) tr[ri * 32 + b] = ff_cur[base_ff + (r0 + ri) * W + b];
                            transpose64x64_avx2(tr);
                            for (int s = 0; s < 64; s++) {
                                alignas(32) uint64_t q4[4]; _mm256_store_si256(reinterpret_cast<__m256i*>(q4), tr[s]);
                                for (int l = 0; l < 4; l++) { uint32_t* dst = rf32_all + ((size_t)l * 64 + s) * R + r0; dst[0] = (uint32_t)q4[l]; if (nr > 1) dst[1] = (uint32_t)(q4[l] >> 32); }
                            }
                        }
                    } else {
                        for (int r = 0; r < R; r++) {
                            for (int b = 0; b < W; b++) tr[b] = ff_cur[base_ff + r * W + b];
                            for (int b = W; b < 64; b++) tr[b] = zero;
                            transpose64x64_avx2(tr);
                            for (int s = 0; s < 64; s++) {
                                alignas(32) uint64_t q4[4]; _mm256_store_si256(reinterpret_cast<__m256i*>(q4), tr[s]);
                                for (int l = 0; l < 4; l++) rf64_all[((size_t)l * 64 + s) * R + r] = q4[l];
                            }
                        }
                    }
                    if (raddr8) {
                        for (int p = 0; p < n_rp; p++) {
                            uint8_t* ad = raddr8 + (size_t)p * 256; const SigSrc* ss = &rp_sels_flat[(size_t)p * B];
                            alignas(32) uint8_t sbytes[8][32];
                            for (int k = 0; k < B; k++) _mm256_store_si256(reinterpret_cast<__m256i*>(sbytes[k]), ss[k].is_pi ? pi_buf[ss[k].idx] : ff_cur[ss[k].idx]);
                            for (int b = 0; b < 32; b++) { uint64_t acc = 0; for (int k = 0; k < B; k++) acc |= spread8[sbytes[k][b]] << k; memcpy(ad + b * 8, &acc, 8); }
                        }
                        if (rf16_all) {
                            for (int gi = 0; gi < n_rg; gi += 4) {
                                int ngp = std::min(4, n_rg - gi); alignas(32) __m256i tv[64];
                                if (ngp == 4) {
                                    const FlatRG &g0=frg[gi], &g1=frg[gi+1], &g2=frg[gi+2], &g3=frg[gi+3];
                                    const uint8_t *a0=raddr8+(size_t)g0.port_idx*256, *a1=raddr8+(size_t)g1.port_idx*256, *a2=raddr8+(size_t)g2.port_idx*256, *a3=raddr8+(size_t)g3.port_idx*256;
                                    for (int s = 0; s < 64; s++) {
                                        uint64_t q[4];
                                        for (int l = 0; l < 4; l++) {
                                            const uint16_t* row = rf16_all + ((size_t)l * 64 + s) * R; int o = l * 64 + s;
                                            q[l] = (uint64_t)row[(a0[o]&g0.addr_mask)+g0.base_reg] | ((uint64_t)row[(a1[o]&g1.addr_mask)+g1.base_reg]<<16) | ((uint64_t)row[(a2[o]&g2.addr_mask)+g2.base_reg]<<32) | ((uint64_t)row[(a3[o]&g3.addr_mask)+g3.base_reg]<<48);
                                        }
                                        tv[s] = _mm256_load_si256(reinterpret_cast<const __m256i*>(q));
                                    }
                                } else {
                                    for (int s = 0; s < 64; s++) {
                                        uint64_t q[4] = {};
                                        for (int l = 0; l < 4; l++) { const uint16_t* row = rf16_all + ((size_t)l * 64 + s) * R; int o = l * 64 + s; for (int qq = 0; qq < ngp; qq++) { const FlatRG& g = frg[gi+qq]; q[l] |= ((uint64_t)row[(raddr8[(size_t)g.port_idx*256+o]&g.addr_mask)+g.base_reg])<<(qq*16); } }
                                        tv[s] = _mm256_load_si256(reinterpret_cast<const __m256i*>(q));
                                    }
                                }
                                transpose64x64_avx2(tv);
                                for (int qq = 0; qq < ngp; qq++) { const FlatRG& rg = frg[gi+qq]; const auto* bp = &rg_bits_flat[rg.bit_off]; int bb = qq * 16; for (int bi = 0; bi < rg.n_bits; bi++) pi_buf[bp[bi].second] = tv[bb + bp[bi].first]; }
                            }
                        } else if (rf32_all) {
                            for (int gi = 0; gi < n_rg; gi += 2) {
                                int ngp = std::min(2, n_rg - gi); alignas(32) __m256i tv[64];
                                if (ngp == 2) {
                                    const FlatRG &g0=frg[gi], &g1=frg[gi+1]; const uint8_t *a0=raddr8+(size_t)g0.port_idx*256, *a1=raddr8+(size_t)g1.port_idx*256;
                                    for (int s = 0; s < 64; s++) {
                                        uint64_t q[4];
                                        for (int l = 0; l < 4; l++) { const uint32_t* row = rf32_all + ((size_t)l * 64 + s) * R; int o = l * 64 + s; q[l] = (uint64_t)row[(a0[o]&g0.addr_mask)+g0.base_reg] | ((uint64_t)row[(a1[o]&g1.addr_mask)+g1.base_reg]<<32); }
                                        tv[s] = _mm256_load_si256(reinterpret_cast<const __m256i*>(q));
                                    }
                                } else {
                                    const FlatRG& g0 = frg[gi]; const uint8_t* a0 = raddr8 + (size_t)g0.port_idx * 256;
                                    for (int s = 0; s < 64; s++) { uint64_t q[4]; for (int l = 0; l < 4; l++) q[l] = (uint64_t)rf32_all[((size_t)l*64+s)*R+((a0[l*64+s]&g0.addr_mask)+g0.base_reg)]; tv[s] = _mm256_load_si256(reinterpret_cast<const __m256i*>(q)); }
                                }
                                transpose64x64_avx2(tv);
                                for (int qq = 0; qq < ngp; qq++) { const FlatRG& rg = frg[gi+qq]; const auto* bp = &rg_bits_flat[rg.bit_off]; int bb = qq * 32; for (int bi = 0; bi < rg.n_bits; bi++) pi_buf[bp[bi].second] = tv[bb + bp[bi].first]; }
                            }
                        } else {
                            for (int gi = 0; gi < n_rg; gi++) {
                                const FlatRG& g0 = frg[gi]; const uint8_t* a0 = raddr8 + (size_t)g0.port_idx * 256; alignas(32) __m256i tv[64];
                                for (int s = 0; s < 64; s++) { uint64_t q[4]; for (int l = 0; l < 4; l++) q[l] = rf64_all[((size_t)l*64+s)*R+((a0[l*64+s]&g0.addr_mask)+g0.base_reg)]; tv[s] = _mm256_load_si256(reinterpret_cast<const __m256i*>(q)); }
                                transpose64x64_avx2(tv);
                                const auto* bp = &rg_bits_flat[g0.bit_off]; for (int bi = 0; bi < g0.n_bits; bi++) pi_buf[bp[bi].second] = tv[bp[bi].first];
                            }
                        }
                    } else {
                        for (int l = 0; l < 4; l++) {
                            for (int p = 0; p < n_rp; p++) {
                                uint16_t* ad = raddr16 + (size_t)p * 64; memset(ad, 0, 128); const SigSrc* ss = &rp_sels_flat[(size_t)p * B];
                                for (int k = 0; k < B; k++) { uint64_t w = reinterpret_cast<const uint64_t*>(ss[k].is_pi ? &pi_buf[ss[k].idx] : &ff_cur[ss[k].idx])[l]; uint16_t bit = (uint16_t)(1u<<k); while(w){ int s=__builtin_ctzll(w); w&=w-1; ad[s]|=bit; } }
                            }
                            for (int gi = 0; gi < n_rg; gi++) {
                                const FlatRG& g = frg[gi]; const uint16_t* ad = raddr16 + (size_t)g.port_idx * 64; alignas(32) uint64_t tv[64];
                                if (rf16_all) for (int s = 0; s < 64; s++) tv[s] = rf16_all[((size_t)l*64+s)*R+((ad[s]&g.addr_mask)+g.base_reg)];
                                else if (rf32_all) for (int s = 0; s < 64; s++) tv[s] = rf32_all[((size_t)l*64+s)*R+((ad[s]&g.addr_mask)+g.base_reg)];
                                else for (int s = 0; s < 64; s++) tv[s] = rf64_all[((size_t)l*64+s)*R+((ad[s]&g.addr_mask)+g.base_reg)];
                                transpose64x64_fixed(tv);
                                const auto* bp = &rg_bits_flat[g.bit_off]; for (int bi = 0; bi < g.n_bits; bi++) reinterpret_cast<uint64_t*>(&pi_buf[bp[bi].second])[l] = tv[bp[bi].first];
                            }
                        }
                    }
                } else if (n_rg > 0 && t == 0) {
                    const __m256i zero = _mm256_setzero_si256();
                    for (const auto& bp : rg_bits_flat) pi_buf[bp.second] = zero;
                }
#ifdef _WIN32
                if (jfn) jfn(slots, ff_cur, ff_next, pi_buf, out_buf);
                else
#endif
                eval_dag_cpp(dag, slots, ff_cur, ff_next, pi_buf, out_buf);
                accumulate_digests_256_branchless(h_vec, out_buf, &mix_tbl[(size_t)t * O], O, mask4);
                std::swap(ff_cur, ff_next);
            }
            alignas(32) uint64_t h_out[256]; memcpy(h_out, h_vec, sizeof(h_out));
            for (int k = 0; k < cnt; k++) result[m0 + k] = h_out[k];
        }
        _aligned_free(slots); _aligned_free(ff_cur); _aligned_free(ff_next); _aligned_free(pi_buf); _aligned_free(out_buf);
        if (rf16_all) _aligned_free(rf16_all); if (rf32_all) _aligned_free(rf32_all); if (rf64_all) _aligned_free(rf64_all);
        if (raddr8) _aligned_free(raddr8); if (raddr16) _aligned_free(raddr16);
    }
    return result;
}

std::vector<uint64_t> simulate(const Circuit& c) {
    const int I = c.I, F = c.F, O = c.O, M = c.M, T = c.T;
    if (M <= 0 || T <= 0 || O <= 0) return std::vector<uint64_t>(std::max(0, M), 0);

    RF1Plan rf = detect_rf1(c, 7);
    if (rf.valid) return simulate_rf1(c, rf);

    std::vector<uint64_t> result(M, 0);
    OptimizedDAG dag = build_dag_fast(c);
    std::vector<uint64_t> mix_tbl((size_t)T * O);
    for (int t = 0; t < T; t++) { uint64_t b = (uint64_t)t * O; for (int j = 0; j < O; j++) mix_tbl[b + j] = mix64(b + j); }
    alignas(32) __m256i mask4[16];
    for (int v = 0; v < 16; v++) mask4[v] = _mm256_set_epi64x((v&8)?-1LL:0LL, (v&4)?-1LL:0LL, (v&2)?-1LL:0LL, (v&1)?-1LL:0LL);
#ifdef _WIN32
    JitCode jc;
    if ((int64_t)M * T >= 64 && dag.num_gates > 0) jc = compile_dag_jit(dag);
    JitFn jit_fn = jc.fn;
#else
    void* jit_fn = nullptr;
#endif
    const int nblocks = (M + 255) / 256, nthreads = std::min(nblocks, omp_get_max_threads()), eff_I = dag.eff_I;
    const size_t alloc_slots =
#ifdef _WIN32
        jit_fn ? (size_t)std::max(16, jc.num_slots + 16) : (size_t)std::max(16, dag.num_gates + 16);
#else
        (size_t)std::max(16, dag.num_gates + 16);
#endif
    const size_t n_ff = (size_t)std::max(1, F), n_pi = (size_t)std::max(1, eff_I), n_out = (size_t)std::max(1, O);
    #pragma omp parallel num_threads(nthreads) if(nthreads > 1)
    {
        __m256i* slots = (__m256i*)_aligned_malloc(alloc_slots * 32, 32);
        __m256i* ff_cur = (__m256i*)_aligned_malloc(n_ff * 32, 32);
        __m256i* ff_next = (__m256i*)_aligned_malloc(n_ff * 32, 32);
        __m256i* pi_buf = (__m256i*)_aligned_malloc(n_pi * 32, 32);
        __m256i* out_buf = (__m256i*)_aligned_malloc(n_out * 32, 32);
        alignas(32) __m256i h_vec[64]; alignas(32) uint64_t rng_state[256];
        #pragma omp for schedule(static)
        for (int blk = 0; blk < nblocks; blk++) {
            int m0 = blk * 256, cnt = std::min(256, M - m0);
            for (int k = 0; k < 256; k++) rng_state[k] = mix64(c.seed ^ (uint64_t)(m0 + (k < cnt ? k : 0)));
            memset(ff_cur, 0, n_ff * 32); memset(h_vec, 0, sizeof(h_vec));
            for (int t = 0; t < T; t++) {
                if (eff_I > 0) {
                    alignas(32) uint64_t raw[4][64];
                    for (int lane = 0; lane < 4; lane++) {
                        uint64_t* dst = raw[lane]; uint64_t* st = rng_state + lane * 64;
                        for (int k = 0; k < 64; k++) dst[k] = splitmix64_next(&st[k]);
                        transpose64x64_fixed(dst);
                    }
                    for (int i = 0; i < eff_I; i++) pi_buf[i] = _mm256_set_epi64x((long long)raw[3][i], (long long)raw[2][i], (long long)raw[1][i], (long long)raw[0][i]);
                }
#ifdef _WIN32
                if (jit_fn) jit_fn(slots, ff_cur, ff_next, pi_buf, out_buf);
                else
#endif
                eval_dag_cpp(dag, slots, ff_cur, ff_next, pi_buf, out_buf);
                accumulate_digests_256_branchless(h_vec, out_buf, &mix_tbl[(size_t)t * O], O, mask4);
                std::swap(ff_cur, ff_next);
            }
            alignas(32) uint64_t h_out[256]; memcpy(h_out, h_vec, sizeof(h_out));
            for (int k = 0; k < cnt; k++) result[m0 + k] = h_out[k];
        }
        _aligned_free(slots); _aligned_free(ff_cur); _aligned_free(ff_next); _aligned_free(pi_buf); _aligned_free(out_buf);
    }
    return result;
}
