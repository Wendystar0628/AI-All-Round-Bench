#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <immintrin.h>
#include <memory>
#include <omp.h>
#include <vector>
#include <windows.h>

static constexpr int g_exp_mode = 210;
static constexpr int g_exp_threads = 8;
static constexpr int g_seg_gates = 0;
static constexpr int g_rf_min_d = 8;
static constexpr int g_rf_min_taps = 1;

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

static inline uint64_t mix64(uint64_t x) {
    return splitmix64_next(&x);
}

namespace {

enum OpType : uint8_t {
    OP_AND = 0,
    OP_OR = 1,
    OP_XOR = 2,
    OP_ANDN = 3,
    OP_MUX_NN = 4,
    OP_MUX_NI = 5,
    OP_HA = 6,   // s0=a, s1=b -> dst=sum (a^b), dst2=cout (a&b)
    OP_FA = 7,   // s0=a, s1=b, s2=cin -> dst=sum, dst2=cout
    // OP3 (fanout==1 2-gate contraction): op = 8 + opA*5 + opB
    // opA in {0:AND, 1:OR, 2:XOR, 3:ANDN}, t = opA(s0, s1)
    // opB in {0:AND(t,s2), 1:OR(t,s2), 2:XOR(t,s2), 3:ANDN_TN((~t)&s2), 4:ANDN_NT((~s2)&t)}
    OP_3_BASE = 8,
};

struct ExecGate {
    uint8_t op;
    int dst;
    int dst2;
    int s0, s1, s2;
};

struct SimpGate {
    uint8_t op;
    int s0, s1, s2;
};

struct FlatCseTable {
    struct Entry {
        uint32_t fp;
        int32_t idx;
    };
    std::vector<Entry> tab;
    uint32_t mask = 0;

    void init(size_t expected, int n_threads) {
        size_t cap = 64;
        size_t target = (expected * 3) / 2 + 16;
        while (cap < target) cap <<= 1;
        tab.resize(cap);
        Entry* p = tab.data();
        #pragma omp parallel for schedule(static) num_threads(n_threads) if(cap >= 65536)
        for (int64_t i = 0; i < (int64_t)cap; i++) {
            p[i] = {0u, -1};
        }
        mask = (uint32_t)(cap - 1);
    }

    static inline uint64_t hash_key(uint8_t op, int s0, int s1, int s2) {
        uint64_t k1 = ((uint64_t)op << 48) | (uint64_t)(uint32_t)s0;
        uint64_t k2 = ((uint64_t)(uint32_t)s1 << 32) | (uint64_t)(uint32_t)s2;
        uint64_t h = k1 * 0x9E3779B97F4A7C15ULL ^ (k2 * 0xBF58476D1CE4E5B9ULL);
        h ^= h >> 30;
        h *= 0xBF58476D1CE4E5B9ULL;
        h ^= h >> 27;
        h *= 0x94D049BB133111EBULL;
        return h ^ (h >> 31);
    }

    inline int find_or_insert(std::vector<SimpGate>& sgates, uint8_t op, int s0, int s1, int s2) {
        uint64_t h = hash_key(op, s0, s1, s2);
        uint32_t fp = (uint32_t)(h >> 32);
        uint32_t pos = (uint32_t)h & mask;
        while (true) {
            Entry& e = tab[pos];
            if (e.idx < 0) {
                int ni = (int)sgates.size();
                e.fp = fp;
                e.idx = ni;
                sgates.push_back({op, s0, s1, s2});
                return ni;
            }
            if (e.fp == fp) {
                const SimpGate& g = sgates[e.idx];
                if (g.op == op && g.s0 == s0 && g.s1 == s1 && g.s2 == s2) return e.idx;
            }
            pos = (pos + 1) & mask;
        }
    }
};

struct GateFFTarget {
    int ff_idx;
    uint8_t inv;
    uint8_t is_dst2;
};

struct DirectFF {
    int ff_idx;
    int src_slot;
    uint8_t inv;
};

struct RFSelSource {
    uint8_t is_ff;
    int buf_idx;
};

struct RFGatherTap {
    uint8_t bit;
    int sig_slot;
};

struct RFGatherGroup {
    uint8_t mask;
    uint8_t base;
    uint8_t half;
    uint32_t tap_beg;
    uint32_t tap_end;
};

struct RFPortRuntime {
    std::vector<RFSelSource> sels;
    std::vector<int> full_sig_slot;
    bool has_full = false;
};

struct RFWritePortRuntime {
    RFSelSource we_src;
    uint8_t we_inv = 0;
    bool identity_map = true;
    uint8_t addr_inv[8] = {};
    RFSelSource addr_src[8];
    uint8_t data_inv[64] = {};
    RFSelSource data_src[64];
    uint8_t code_to_row[256] = {};
};

struct RFRuntime {
    bool active = false;
    bool write_active = false;
    bool any_sel_is_rf_ff = false;
    int N = 0, W = 0, D = 0, stride_w = 1;
    std::vector<int> ff_idx_flat; // size N * W -> ff_cur index
    std::vector<uint8_t> ff_need_unpack; // size N * W
    int num_unpack_ffs = 0;
    std::vector<RFPortRuntime> ports;
    std::vector<int> port_grp_head;
    std::vector<RFGatherGroup> port_grps;
    std::vector<RFGatherTap> grp_taps;
    std::vector<RFWritePortRuntime> wports;
};

struct CompiledCircuit {
    int num_pi = 0;
    int num_rf_outs = 0;
    int num_ff = 0;
    int num_slots = 0;
    int num_sig_buf_slots = 2;
    std::vector<int> pi_orig_idx;
    std::vector<int> out_slot;
    std::vector<uint8_t> out_inv;
    std::vector<uint8_t> out_is_ff;
    std::vector<int> out_buf_idx;
    std::vector<ExecGate> gates;
    std::vector<uint8_t> gate_die_mask;
    std::vector<int> gate_ff_head;
    std::vector<GateFFTarget> gate_ff_target;
    std::vector<DirectFF> direct_ffs;
    std::vector<uint8_t> slot_is_pinned_end;
    RFRuntime rf;
};

struct RFDetectNode {
    int port_idx = -1;
    uint8_t depth = 0;
    uint8_t base = 0;
    uint8_t bit = 0;
};

struct RFWritePortDetect {
    int we_sig = 1;
    uint8_t we_inv = 0;
    std::vector<int> addr_sigs; // size D
    std::vector<int> data_sigs; // size W
    uint8_t code_to_row[256] = {};
};

struct RFDetectResult {
    bool active = false;
    bool write_active = false;
    int N = 0, W = 0, D = 0;
    std::vector<int> ff_orig_flat; // size N * W -> orig FF id
    std::vector<uint8_t> is_rf_ff; // size F
    std::vector<std::vector<int>> port_sels; // [P][D] -> orig signal id (< gate_base)
    std::vector<RFDetectNode> gate_tag; // size G
    std::vector<RFWritePortDetect> wports;
};

static RFDetectResult detect_register_file(const Circuit& c, int rf_min_d_hint = 8, int n_threads = 8) {
    RFDetectResult res;
    if (c.F < 64 || c.G < 512) return res;
    const int F = c.F, G = c.G;
    const int ff_base = c.I + 2;
    const int gate_base = c.I + c.F + 2;

    // 1. Flat write-enable MUX chain detection (zero inner std::vector allocations!)
    struct WMeta { int f; int off; int len; uint64_t hash; };
    std::vector<WMeta> wchains;
    wchains.reserve(F);
    std::vector<int> wc_sels, wc_news;
    wc_sels.reserve(F * 16);
    wc_news.reserve(F * 16);
    int tmp_s[65], tmp_n[65];

    for (int f = 0; f < F; f++) {
        int cur = c.d[f];
        if (cur < gate_base || c.type[cur - gate_base] != 7) continue;
        int len = 0;
        bool ok = true;
        while (cur >= gate_base) {
            int g = cur - gate_base;
            if (c.type[g] != 7 || len >= 64) { ok = false; break; }
            tmp_s[len] = c.in0[g];
            tmp_n[len] = c.in2[g];
            len++;
            cur = c.in1[g];
        }
        if (ok && cur == ff_base + f && len >= 4) {
            uint64_t h = (uint64_t)len;
            int off = (int)wc_sels.size();
            for (int k = 0; k < len; k++) {
                h = h * 0x9E3779B97F4A7C15ULL ^ (uint64_t)tmp_s[k];
                wc_sels.push_back(tmp_s[k]);
                wc_news.push_back(tmp_n[k]);
            }
            wchains.push_back({f, off, len, h});
        }
    }
    const int n_wc = (int)wchains.size();
    if (n_wc < 256) return res;

    std::vector<int> w_order(n_wc);
    for (int i = 0; i < n_wc; i++) w_order[i] = i;
    std::sort(w_order.begin(), w_order.end(), [&](int a, int b) {
        const WMeta& wa = wchains[a], &wb = wchains[b];
        if (wa.len != wb.len) return wa.len < wb.len;
        if (wa.hash != wb.hash) return wa.hash < wb.hash;
        for (int k = 0; k < wa.len; k++) {
            if (wc_sels[wa.off + k] != wc_sels[wb.off + k]) return wc_sels[wa.off + k] < wc_sels[wb.off + k];
        }
        return wa.f < wb.f;
    });

    struct WGroup { int w; int off_wc_start; };
    std::vector<int> grp_ffs;
    grp_ffs.reserve(n_wc);
    std::vector<std::pair<int, int>> groups_span; // (w, start_idx in grp_ffs)
    groups_span.reserve(512);
    for (int i = 0; i < n_wc;) {
        int j = i + 1;
        const WMeta& wa = wchains[w_order[i]];
        while (j < n_wc) {
            const WMeta& wb = wchains[w_order[j]];
            if (wb.len != wa.len || wb.hash != wa.hash) break;
            bool eq = true;
            for (int k = 0; k < wa.len; k++) if (wc_sels[wa.off + k] != wc_sels[wb.off + k]) { eq = false; break; }
            if (!eq) break;
            j++;
        }
        int cnt = j - i;
        if (cnt >= 8 && cnt <= 64) {
            groups_span.push_back({cnt, (int)grp_ffs.size()});
            for (int k = i; k < j; k++) grp_ffs.push_back(wchains[w_order[k]].f);
        }
        i = j;
    }
    if (groups_span.empty()) return res;

    int hist_w[65] = {};
    for (const auto& gs : groups_span) hist_w[gs.first]++;
    int best_W = -1, best_N = 0;
    for (int w = 8; w <= 64; w++) {
        int n = hist_w[w];
        if (n >= 32 && n <= 256 && (n & (n - 1)) == 0 && n * w > best_N * std::max(0, best_W)) {
            best_W = w;
            best_N = n;
        }
    }
    if (best_W < 0) return res;

    int D = 0;
    while ((1 << D) < best_N) D++;
    const int N = best_N, W = best_W;

    std::vector<int> ff_word(F, -1);
    int wid = 0;
    for (const auto& gs : groups_span) {
        if (gs.first != W) continue;
        for (int b = 0; b < W; b++) ff_word[grp_ffs[gs.second + b]] = wid;
        wid++;
    }

    // 2. Bottom-up uniform-selector binary MUX tree detection (d = 1..D)
    struct SeqEntry { int parent; int sel; };
    std::vector<SeqEntry> seq_nodes;
    seq_nodes.reserve(16384);
    seq_nodes.push_back({-1, -1});
    struct PairHashTab {
        std::vector<uint64_t> keys;
        std::vector<int> vals;
        uint32_t mask = 0;
        size_t sz = 0;
        void init(size_t cap) {
            keys.assign(cap, ~0ULL);
            vals.assign(cap, -1);
            mask = (uint32_t)(cap - 1);
            sz = 0;
        }
        void rehash() {
            size_t ncap = keys.size() * 2;
            std::vector<uint64_t> nk(ncap, ~0ULL);
            std::vector<int> nv(ncap, -1);
            uint32_t nm = (uint32_t)(ncap - 1);
            for (size_t i = 0; i < keys.size(); i++) {
                if (vals[i] < 0) continue;
                uint64_t h = keys[i] * 0x9E3779B97F4A7C15ULL; h ^= h >> 30;
                uint32_t pos = (uint32_t)h & nm;
                while (nv[pos] >= 0) pos = (pos + 1) & nm;
                nk[pos] = keys[i]; nv[pos] = vals[i];
            }
            keys.swap(nk); vals.swap(nv); mask = nm;
        }
        int intern(std::vector<SeqEntry>& nodes, int parent, int sel) {
            if ((sz + 1) * 2 >= keys.size()) rehash();
            uint64_t key = ((uint64_t)(uint32_t)parent << 32) | (uint32_t)sel;
            uint64_t h = key * 0x9E3779B97F4A7C15ULL; h ^= h >> 30;
            uint32_t pos = (uint32_t)h & mask;
            while (true) {
                if (vals[pos] < 0) {
                    int id = (int)nodes.size();
                    nodes.push_back({parent, sel});
                    keys[pos] = key; vals[pos] = id; sz++;
                    return id;
                }
                if (keys[pos] == key) return vals[pos];
                pos = (pos + 1) & mask;
            }
        }
    };
    PairHashTab pair_tab;
    pair_tab.init(1 << 14);

    std::vector<uint8_t> tdepth(G, 0);
    std::vector<int> seq_id(G, 0);
    struct GMux { int g, g1, g2, sel; };
    std::vector<GMux> gate_mux;
    gate_mux.reserve(G / 4);

    const int rfd_th = std::min(8, n_threads);
    std::vector<std::vector<GMux>> gm_loc(rfd_th);
    std::vector<std::vector<std::pair<int, int>>> d1_loc(rfd_th);
    #pragma omp parallel num_threads(rfd_th) if(G >= 32768 && rfd_th > 1)
    {
        int tid = (G >= 32768 && rfd_th > 1) ? omp_get_thread_num() : 0;
        int nt = (G >= 32768 && rfd_th > 1) ? rfd_th : 1;
        int g0 = (int)(((int64_t)tid * G) / nt), g1 = (int)(((int64_t)(tid + 1) * G) / nt);
        auto& lgm = gm_loc[tid]; lgm.reserve((g1 - g0) / 4);
        auto& ld1 = d1_loc[tid]; ld1.reserve(4096);
        for (int g = g0; g < g1; g++) {
            if (c.type[g] != 7 || c.in0[g] >= gate_base) continue;
            int i1 = c.in1[g], i2 = c.in2[g];
            if (i1 >= gate_base && i2 >= gate_base) {
                lgm.push_back({g, i1 - gate_base, i2 - gate_base, c.in0[g]});
            } else if (i1 >= ff_base && i1 < gate_base && i2 >= ff_base && i2 < gate_base) {
                int f1 = i1 - ff_base, f2 = i2 - ff_base;
                if (ff_word[f1] >= 0 && ff_word[f2] >= 0 && ff_word[f1] != ff_word[f2]) {
                    ld1.push_back({g, c.in0[g]});
                }
            }
        }
    }
    size_t tot_gm = 0; for (int t = 0; t < rfd_th; t++) tot_gm += gm_loc[t].size();
    gate_mux.reserve(tot_gm);
    for (int t = 0; t < rfd_th; t++) {
        gate_mux.insert(gate_mux.end(), gm_loc[t].begin(), gm_loc[t].end());
        for (auto [g, sel] : d1_loc[t]) {
            tdepth[g] = 1;
            seq_id[g] = pair_tab.intern(seq_nodes, 0, sel);
        }
    }

    std::vector<std::pair<int, int>> full_roots;
    full_roots.reserve(8192);
    std::vector<GMux> next_gm;
    next_gm.reserve(gate_mux.size());
    for (int d = 2; d <= D; d++) {
        bool any = false;
        next_gm.clear();
        for (const auto& gm : gate_mux) {
            uint8_t d1 = tdepth[gm.g1], d2 = tdepth[gm.g2];
            if (d1 == d - 1 && d2 == d - 1) {
                if (seq_id[gm.g1] == seq_id[gm.g2]) {
                    int ns = pair_tab.intern(seq_nodes, seq_id[gm.g1], gm.sel);
                    tdepth[gm.g] = (uint8_t)d;
                    seq_id[gm.g] = ns;
                    if (d == D) full_roots.push_back({ns, gm.g});
                    any = true;
                }
            } else if ((d1 == 0 || d1 >= d) && (d2 == 0 || d2 >= d)) {
                next_gm.push_back(gm);
            }
        }
        gate_mux.swap(next_gm);
        if (!any) break;
    }
    if (full_roots.empty()) return res;
    std::sort(full_roots.begin(), full_roots.end());

    auto get_leaves = [&](int root_g, int cur_d, std::vector<int>& out) {
        out.resize(N);
        int cur_arr[256], nxt_arr[256];
        cur_arr[0] = root_g;
        int cnt = 1;
        for (int dd = cur_d; dd >= 2; dd--) {
            for (int i = 0; i < cnt; i++) {
                int cg = cur_arr[i];
                nxt_arr[2 * i] = c.in1[cg] - gate_base;
                nxt_arr[2 * i + 1] = c.in2[cg] - gate_base;
            }
            cnt *= 2;
            memcpy(cur_arr, nxt_arr, cnt * sizeof(int));
        }
        for (int i = 0; i < cnt; i++) {
            int cg = cur_arr[i];
            out[2 * i] = c.in1[cg] - ff_base;
            out[2 * i + 1] = c.in2[cg] - ff_base;
        }
    };

    std::vector<int> ff_canon_word(F, -1), ff_bit(F, -1), word_bit_to_ff(N * W, -1);
    std::vector<int> lv;
    bool base_established = false;
    for (size_t idx = 0; idx < full_roots.size();) {
        int sid = full_roots[idx].first;
        size_t jdx = idx + 1;
        while (jdx < full_roots.size() && full_roots[jdx].first == sid) jdx++;
        if (!base_established && (int)(jdx - idx) == W) {
            std::vector<int> canon_map(N, -1);
            get_leaves(full_roots[idx].second, D, lv);
            bool ok0 = ((int)lv.size() == N);
            for (int r = 0; r < N && ok0; r++) {
                int ow = ff_word[lv[r]];
                if (ow < 0 || canon_map[ow] >= 0) ok0 = false;
                else canon_map[ow] = r;
            }
            if (ok0) {
                for (int f = 0; f < F; f++) if (ff_word[f] >= 0) ff_canon_word[f] = canon_map[ff_word[f]];
                bool ok_all = true;
                for (size_t b = 0; b < (size_t)W && ok_all; b++) {
                    get_leaves(full_roots[idx + b].second, D, lv);
                    for (int r = 0; r < N; r++) {
                        int f = lv[r];
                        if (ff_canon_word[f] != r || ff_bit[f] >= 0) { ok_all = false; break; }
                        ff_bit[f] = (int)b;
                        word_bit_to_ff[r * W + (int)b] = f;
                    }
                }
                if (ok_all) { base_established = true; break; }
                std::fill(ff_canon_word.begin(), ff_canon_word.end(), -1);
                std::fill(ff_bit.begin(), ff_bit.end(), -1);
                std::fill(word_bit_to_ff.begin(), word_bit_to_ff.end(), -1);
            }
        }
        idx = jdx;
    }
    if (!base_established) return res;

    // 4. Verify every port group in PARALLEL + skip internal 2M-node tstk when rf_min_d >= D!
    std::vector<std::pair<size_t, size_t>> p_ranges;
    for (size_t idx = 0; idx < full_roots.size();) {
        int sid = full_roots[idx].first;
        size_t jdx = idx + 1;
        while (jdx < full_roots.size() && full_roots[jdx].first == sid) jdx++;
        p_ranges.push_back({idx, jdx});
        idx = jdx;
    }
    const int n_pr = (int)p_ranges.size();
    struct PortMatch { int sid; std::vector<std::pair<int, uint8_t>> roots_col; };
    std::vector<PortMatch> p_matches(n_pr);
    #pragma omp parallel num_threads(std::min(8, n_threads)) if(n_pr >= 4)
    {
        std::vector<int> loc_lv(N);
        #pragma omp for schedule(dynamic, 1)
        for (int pi = 0; pi < n_pr; pi++) {
            auto [idx, jdx] = p_ranges[pi];
            p_matches[pi].sid = full_roots[idx].first;
            for (size_t k = idx; k < jdx; k++) {
                int root_g = full_roots[k].second;
                int cur_arr[256], nxt_arr[256];
                cur_arr[0] = root_g;
                int cnt = 1;
                for (int dd = D; dd >= 2; dd--) {
                    for (int i = 0; i < cnt; i++) {
                        int cg = cur_arr[i];
                        nxt_arr[2 * i] = c.in1[cg] - gate_base;
                        nxt_arr[2 * i + 1] = c.in2[cg] - gate_base;
                    }
                    cnt *= 2;
                    memcpy(cur_arr, nxt_arr, cnt * sizeof(int));
                }
                for (int i = 0; i < cnt; i++) {
                    int cg = cur_arr[i];
                    loc_lv[2 * i] = c.in1[cg] - ff_base;
                    loc_lv[2 * i + 1] = c.in2[cg] - ff_base;
                }
                int col = ff_bit[loc_lv[0]];
                if (col < 0 || ff_canon_word[loc_lv[0]] != 0) continue;
                bool ok = true;
                for (int r = 0; r < N; r++) {
                    if (loc_lv[r] != word_bit_to_ff[r * W + col]) { ok = false; break; }
                }
                if (ok) p_matches[pi].roots_col.push_back({root_g, (uint8_t)col});
            }
        }
    }

    res.gate_tag.resize(G);
    const bool tag_internal = (rf_min_d_hint > 0 && rf_min_d_hint < D);
    struct TItem { int g; uint8_t d; uint8_t base; };
    std::vector<TItem> tstk;
    if (tag_internal) tstk.reserve(N * 2);
    for (int pi = 0; pi < n_pr; pi++) {
        if (p_matches[pi].roots_col.empty()) continue;
        int port_idx = (int)res.port_sels.size();
        std::vector<int> sels(D);
        int cur_s = p_matches[pi].sid;
        for (int d = D - 1; d >= 0; d--) {
            sels[d] = seq_nodes[cur_s].sel;
            cur_s = seq_nodes[cur_s].parent;
        }
        res.port_sels.push_back(std::move(sels));
        for (auto [root_g, col] : p_matches[pi].roots_col) {
            if (res.gate_tag[root_g].port_idx < 0) {
                res.gate_tag[root_g] = {port_idx, (uint8_t)D, 0, col};
                if (tag_internal) {
                    tstk.clear();
                    tstk.push_back({root_g, (uint8_t)D, 0});
                    while (!tstk.empty()) {
                        TItem it = tstk.back(); tstk.pop_back();
                        if (it.d <= 1) continue;
                        int g1 = c.in1[it.g] - gate_base, g2 = c.in2[it.g] - gate_base;
                        uint8_t nd = (uint8_t)(it.d - 1);
                        uint8_t b1 = it.base, b2 = (uint8_t)(it.base + (1u << nd));
                        if (res.gate_tag[g1].port_idx < 0) { res.gate_tag[g1] = {port_idx, nd, b1, col}; tstk.push_back({g1, nd, b1}); }
                        if (res.gate_tag[g2].port_idx < 0) { res.gate_tag[g2] = {port_idx, nd, b2, col}; tstk.push_back({g2, nd, b2}); }
                    }
                }
            }
        }
    }

    if (res.port_sels.empty()) {
        res.gate_tag.clear();
        return res;
    }
    res.active = true;
    res.N = N;
    res.W = W;
    res.D = D;
    res.ff_orig_flat = std::move(word_bit_to_ff);
    res.is_rf_ff.assign(F, 0);
    for (int f : res.ff_orig_flat) res.is_rf_ff[f] = 1;

    // 5. Write-Port + Write-Decoder Verification (using flat wc_sels / wc_news!)
    std::vector<int> ff_to_wc(F, -1);
    for (int i = 0; i < n_wc; i++) ff_to_wc[wchains[i].f] = i;

    int wi00 = ff_to_wc[res.ff_orig_flat[0]];
    int P_w = (wi00 >= 0) ? wchains[wi00].len : -1;
    bool write_ok = (P_w > 0 && P_w <= 64);
    for (int r = 0; r < N && write_ok; r++) {
        for (int b = 0; b < W; b++) {
            int f = res.ff_orig_flat[r * W + b];
            int wi = ff_to_wc[f];
            if (wi < 0 || wchains[wi].len != P_w) { write_ok = false; break; }
            if (b > 0) {
                int wi0 = ff_to_wc[res.ff_orig_flat[r * W]];
                for (int p = 0; p < P_w; p++) if (wc_sels[wchains[wi].off + p] != wc_sels[wchains[wi0].off + p]) { write_ok = false; break; }
                if (!write_ok) break;
            }
            if (r > 0) {
                int w0b = ff_to_wc[res.ff_orig_flat[b]];
                for (int p = 0; p < P_w; p++) if (wc_news[wchains[wi].off + p] != wc_news[wchains[w0b].off + p]) { write_ok = false; break; }
                if (!write_ok) break;
            }
        }
    }

    if (write_ok) {
        std::vector<RFWritePortDetect> wps(P_w);
        constexpr uint32_t PN_CAP = 8192, PN_MASK = PN_CAP - 1;
        std::vector<int> pn_key(PN_CAP, -1);
        std::vector<uint16_t> pn_pos(PN_CAP, 0), pn_neg(PN_CAP, 0);
        std::vector<uint32_t> touched_slots; touched_slots.reserve(1024);
        auto pn_find = [&](int base, bool insert) -> uint32_t {
            uint32_t pos = ((uint32_t)base * 2654435761u) & PN_MASK;
            while (pn_key[pos] != -1 && pn_key[pos] != base) pos = (pos + 1) & PN_MASK;
            if (insert && pn_key[pos] == -1) {
                pn_key[pos] = base; pn_pos[pos] = 0; pn_neg[pos] = 0;
                touched_slots.push_back(pos);
            }
            return pos;
        };
        std::vector<int> stk_w, local_vis; stk_w.reserve(64); local_vis.reserve(64);
        std::vector<int> leaf_lits[256];
        for (int p = 0; p < P_w && write_ok; p++) {
            int sel_r[256];
            for (int r = 0; r < N; r++) sel_r[r] = wc_sels[wchains[ff_to_wc[res.ff_orig_flat[r * W]]].off + p];
            for (uint32_t ts : touched_slots) pn_key[ts] = -1;
            touched_slots.clear();
            for (int r = 0; r < N && write_ok; r++) {
                stk_w.clear(); stk_w.push_back(sel_r[r]);
                local_vis.clear();
                while (!stk_w.empty()) {
                    int s = stk_w.back(); stk_w.pop_back();
                    if (s >= gate_base && c.type[s - gate_base] == 0) {
                        int g = s - gate_base;
                        stk_w.push_back(c.in0[g]); stk_w.push_back(c.in1[g]);
                    }
                    int base = s, inv = 0;
                    if (s >= gate_base && c.type[s - gate_base] == 6) { base = c.in0[s - gate_base]; inv = 1; }
                    int lit = (base << 1) | inv;
                    if (std::find(local_vis.begin(), local_vis.end(), lit) == local_vis.end()) {
                        local_vis.push_back(lit);
                        if (touched_slots.size() >= 4096) { write_ok = false; break; }
                        uint32_t slot = pn_find(base, true);
                        if (inv) pn_neg[slot]++; else pn_pos[slot]++;
                    }
                }
            }
            for (int r = 0; r < N && write_ok; r++) {
                leaf_lits[r].clear();
                stk_w.clear(); stk_w.push_back(sel_r[r]);
                while (!stk_w.empty()) {
                    int s = stk_w.back(); stk_w.pop_back();
                    uint32_t sl = pn_find(s, false);
                    uint16_t pw = (pn_key[sl] == s) ? pn_pos[sl] : 0;
                    uint16_t nw = (pn_key[sl] == s) ? pn_neg[sl] : 0;
                    if (pw == N && nw == 0) { leaf_lits[r].push_back(s << 1); continue; }
                    if (s >= gate_base && c.type[s - gate_base] == 6) {
                        int b = c.in0[s - gate_base];
                        leaf_lits[r].push_back((b << 1) | 1); continue;
                    }
                    if (pw > 0 && nw > 0) { leaf_lits[r].push_back(s << 1); continue; }
                    if (s >= gate_base && c.type[s - gate_base] == 0) {
                        int g = s - gate_base;
                        stk_w.push_back(c.in0[g]); stk_w.push_back(c.in1[g]);
                    } else { write_ok = false; break; }
                }
                std::sort(leaf_lits[r].begin(), leaf_lits[r].end());
            }
            if (write_ok) {
                int lcnt = (int)leaf_lits[0].size();
                if (lcnt != D && lcnt != D + 1) write_ok = false;
                for (int r = 1; r < N && write_ok; r++) if ((int)leaf_lits[r].size() != lcnt) write_ok = false;
                if (write_ok) {
                    auto try_assign_write = [&](int cand_we) -> bool {
                        std::vector<int> base_ms; base_ms.reserve(D);
                        bool rem0 = false;
                        for (int l : leaf_lits[0]) {
                            if (cand_we >= 0 && !rem0 && l == cand_we) { rem0 = true; continue; }
                            base_ms.push_back(l >> 1);
                        }
                        if (cand_we >= 0 && !rem0) return false;
                        std::sort(base_ms.begin(), base_ms.end());
                        if ((int)base_ms.size() != D) return false;
                        std::vector<std::pair<int, int>> groups_ms;
                        int n_distinct = 0;
                        for (int d = 0; d < D; ) {
                            int d2 = d + 1;
                            while (d2 < D && base_ms[d2] == base_ms[d]) d2++;
                            groups_ms.push_back({d, d2});
                            n_distinct++;
                            d = d2;
                        }
                        std::vector<uint8_t> seen_code(N, 0);
                        uint8_t tmp_map[256] = {};
                        int reachable = 0;
                        std::vector<int> rlits; rlits.reserve(D);
                        for (int r = 0; r < N; r++) {
                            rlits.clear();
                            bool rem = false;
                            for (int l : leaf_lits[r]) {
                                if (cand_we >= 0 && !rem && l == cand_we) { rem = true; continue; }
                                rlits.push_back(l);
                            }
                            if ((cand_we >= 0 && !rem) || (int)rlits.size() != D) return false;
                            int code = 0; bool dead_word = false;
                            for (auto [g0, g1] : groups_ms) {
                                int b = base_ms[g0];
                                if ((rlits[g0] >> 1) != b) return false;
                                uint8_t inv0 = (uint8_t)(rlits[g0] & 1);
                                for (int d = g0 + 1; d < g1; d++) {
                                    if ((rlits[d] >> 1) != b) return false;
                                    if ((rlits[d] & 1) != inv0) dead_word = true;
                                }
                                if (!dead_word && inv0 == 0) {
                                    for (int d = g0; d < g1; d++) code |= (1 << d);
                                }
                            }
                            if (!dead_word) {
                                if (seen_code[code]) return false;
                                seen_code[code] = 1;
                                tmp_map[code] = (uint8_t)r;
                                reachable++;
                            }
                        }
                        if (reachable != (1 << n_distinct)) return false;
                        if (cand_we >= 0) { wps[p].we_sig = cand_we >> 1; wps[p].we_inv = (uint8_t)(cand_we & 1); }
                        else { wps[p].we_sig = 1; wps[p].we_inv = 0; }
                        wps[p].addr_sigs = std::move(base_ms);
                        for (int c_i = 0; c_i < N; c_i++) wps[p].code_to_row[c_i] = tmp_map[c_i];
                        return true;
                    };
                    if (lcnt == D + 1) {
                        std::vector<int> cands;
                        for (int l : leaf_lits[0]) {
                            bool in_all = true;
                            for (int r = 1; r < N; r++) if (!std::binary_search(leaf_lits[r].begin(), leaf_lits[r].end(), l)) { in_all = false; break; }
                            if (in_all) cands.push_back(l);
                        }
                        cands.erase(std::unique(cands.begin(), cands.end()), cands.end());
                        bool found_we = false;
                        for (int cand_we : cands) if (try_assign_write(cand_we)) { found_we = true; break; }
                        if (!found_we) write_ok = false;
                    } else {
                        if (!try_assign_write(-1)) write_ok = false;
                    }
                    if (write_ok) {
                        wps[p].data_sigs.resize(W);
                        for (int b = 0; b < W; b++) wps[p].data_sigs[b] = wc_news[wchains[ff_to_wc[res.ff_orig_flat[b]]].off + p];
                    }
                }
            }
        }
        if (write_ok) {
            res.write_active = true;
            res.wports = std::move(wps);
        }
    }
    return res;
}

CompiledCircuit compile_circuit(const Circuit& c, int rf_min_d = -1) {
    const int I = c.I, F = c.F, G = c.G, O = c.O, T = c.T;
    const int ff_base = I + 2;
    const int gate_base = I + F + 2;
    const int total_orig = gate_base + G;

    int comp_threads = std::min(8, std::max(1, omp_get_max_threads()));
    RFDetectResult rfd = detect_register_file(c, g_rf_min_d > 0 ? g_rf_min_d : 8, comp_threads);
    if (rf_min_d < 0 && rfd.active) rf_min_d = (g_rf_min_d > 0) ? std::min(g_rf_min_d, rfd.D) : ((rfd.D <= 6) ? rfd.D : 5);
    if (rfd.active && g_rf_min_taps > 1 && rf_min_d < rfd.D) {
        // Count REAL external exits per (port, depth, base, half) where a tagged node in [rf_min_d, D) feeds something other than its parent in the same tree!
        std::vector<uint8_t> is_ext_exit(G, 0);
        for (int g = 0; g < G; g++) {
            const auto& ug = rfd.gate_tag[g];
            int inps[3] = {c.in0[g], (c.type[g] != 6) ? c.in1[g] : -1, (c.type[g] == 7) ? c.in2[g] : -1};
            for (int x : inps) {
                if (x >= gate_base) {
                    int cg = x - gate_base;
                    const auto& tg = rfd.gate_tag[cg];
                    if (tg.port_idx >= 0 && tg.depth >= rf_min_d && tg.depth < rfd.D) {
                        if (ug.port_idx != tg.port_idx || ug.depth != tg.depth + 1) is_ext_exit[cg] = 1;
                    }
                }
            }
        }
        for (int x : c.out) if (x >= gate_base) { const auto& tg = rfd.gate_tag[x - gate_base]; if (tg.port_idx >= 0 && tg.depth >= rf_min_d && tg.depth < rfd.D) is_ext_exit[x - gate_base] = 1; }
        for (int f = 0; f < F; f++) if (!rfd.is_rf_ff[f]) { int x = c.d[f]; if (x >= gate_base) { const auto& tg = rfd.gate_tag[x - gate_base]; if (tg.port_idx >= 0 && tg.depth >= rf_min_d && tg.depth < rfd.D) is_ext_exit[x - gate_base] = 1; } }
        const int stride_w_tmp = (rfd.W > 32) ? 2 : 1;
        std::vector<uint32_t> ekeys; ekeys.reserve(16384);
        for (int g = 0; g < G; g++) {
            if (!is_ext_exit[g]) continue;
            const auto& tg = rfd.gate_tag[g];
            uint8_t hf = (stride_w_tmp == 2) ? (tg.bit >> 5) : 0;
            ekeys.push_back(((uint32_t)tg.port_idx << 18) | ((uint32_t)tg.depth << 10) | ((uint32_t)tg.base << 2) | hf);
        }
        std::sort(ekeys.begin(), ekeys.end());
        for (int g = 0; g < G; g++) {
            auto& tg = rfd.gate_tag[g];
            if (tg.port_idx >= 0 && tg.depth >= rf_min_d && tg.depth < rfd.D) {
                uint8_t hf = (stride_w_tmp == 2) ? (tg.bit >> 5) : 0;
                uint32_t key = ((uint32_t)tg.port_idx << 18) | ((uint32_t)tg.depth << 10) | ((uint32_t)tg.base << 2) | hf;
                auto r1 = std::equal_range(ekeys.begin(), ekeys.end(), key);
                if ((int)(r1.second - r1.first) < g_rf_min_taps) tg.port_idx = -1;
            }
        }
    }
    int rf_cand_max = 0;
    if (rfd.active) {
        for (int g = 0; g < G; g++) {
            if (rfd.gate_tag[g].port_idx >= 0 && rfd.gate_tag[g].depth >= rf_min_d) rf_cand_max++;
        }
        if (rf_cand_max == 0) { rfd.active = false; rfd.write_active = false; }
    }

        // 1. Parallel-packed RawG + Eager skip-done iterative DFS + inline Builder + 8B parallel-init CSE
    const int s_rf_base = 1 + I + F;
    const int sbase = s_rf_base + rf_cand_max;

    struct RawG {
        int32_t in0, in1, in2;
        uint8_t type;
        uint8_t vis;
        uint8_t pad0, pad1;
    };
    std::vector<RawG> raw_g(G);
    #pragma omp parallel for schedule(static) num_threads(comp_threads) if(G >= 32768)
    for (int g = 0; g < G; g++) {
        uint8_t t = c.type[g];
        raw_g[g] = {c.in0[g], (t != 6) ? c.in1[g] : 0, (t == 7) ? c.in2[g] : 0, t, 0, 0, 0};
    }

    std::vector<int> remap(gate_base, 0);
    remap[0] = 0;
    remap[1] = 1;
    for (int i = 0; i < I; i++) remap[2 + i] = (1 + i) << 1;
    for (int f = 0; f < F; f++) remap[ff_base + f] = (1 + I + f) << 1;
    auto get_remap = [&](int sig) -> int {
        return (sig < gate_base) ? remap[sig] : raw_g[sig - gate_base].in0;
    };

    struct RFOutSpec { int port_idx; uint8_t depth; uint8_t base; uint8_t bit; };
    std::vector<RFOutSpec> rf_outs;
    std::vector<uint8_t> port_roots_pushed;
    bool rf_ffs_pushed = false;
    if (rfd.active) {
        rf_outs.reserve(4096);
        port_roots_pushed.assign(rfd.port_sels.size(), 0);
    }

    std::vector<SimpGate> sgates;
    sgates.reserve((size_t)G + (size_t)G / 4 + 64);
    bool use_cse = false;
    FlatCseTable cse;
    if (use_cse) cse.init((size_t)G + 64, comp_threads);

    struct Builder {
        std::vector<SimpGate>& sgates;
        FlatCseTable& cse;
        int sbase;
        bool use_2lvl;
        bool use_cse;

        inline int emit_op(uint8_t op, int s0, int s1, int s2) {
            if (op <= OP_XOR && s0 > s1) std::swap(s0, s1);
            if (!use_cse) { int idx = (int)sgates.size(); sgates.push_back({op, s0, s1, s2}); return (sbase + idx) << 1; }
            int idx = cse.find_or_insert(sgates, op, s0, s1, s2);
            return (sbase + idx) << 1;
        }

        inline int make_and_1(int la, int lb) {
            if (la == 0 || lb == 0) return 0;
            if (la == 1) return lb;
            if (lb == 1) return la;
            if (la == lb) return la;
            if (la == (lb ^ 1)) return 0;
            int ia = la & 1, ib = lb & 1;
            int sa = la >> 1, sb = lb >> 1;
            if (ia == 0 && ib == 0) return emit_op(OP_AND, sa, sb, 0);
            if (ia == 1 && ib == 0) return emit_op(OP_ANDN, sa, sb, 0);
            if (ia == 0 && ib == 1) return emit_op(OP_ANDN, sb, sa, 0);
            return emit_op(OP_OR, sa, sb, 0) ^ 1;
        }

        inline int try_and_2lvl(int l1, int l2) {
            if ((l1 >> 1) < sbase) return -1;
            const SimpGate& g = sgates[(l1 >> 1) - sbase];
            int inv1 = l1 & 1;
            if (g.op == OP_AND && !inv1) {
                int a = g.s0 << 1, b = g.s1 << 1;
                if (l2 == a || l2 == b) return l1;
                if (l2 == (a ^ 1) || l2 == (b ^ 1)) return 0;
            } else if (g.op == OP_OR && inv1) {
                int a = (g.s0 << 1) ^ 1, b = (g.s1 << 1) ^ 1;
                if (l2 == a || l2 == b) return l1;
                if (l2 == (a ^ 1) || l2 == (b ^ 1)) return 0;
            } else if (g.op == OP_ANDN && !inv1) {
                int a = (g.s0 << 1) ^ 1, b = g.s1 << 1;
                if (l2 == a || l2 == b) return l1;
                if (l2 == (a ^ 1) || l2 == (b ^ 1)) return 0;
            } else if (g.op == OP_OR && !inv1) {
                int a = g.s0 << 1, b = g.s1 << 1;
                if (l2 == a || l2 == b) return l2;
                if (l2 == (a ^ 1)) return make_and_1(l2, b);
                if (l2 == (b ^ 1)) return make_and_1(l2, a);
            } else if (g.op == OP_AND && inv1) {
                int a = (g.s0 << 1) ^ 1, b = (g.s1 << 1) ^ 1;
                if (l2 == a || l2 == b) return l2;
                if (l2 == (a ^ 1)) return make_and_1(l2, b);
                if (l2 == (b ^ 1)) return make_and_1(l2, a);
            } else if (g.op == OP_ANDN && inv1) {
                int a = g.s0 << 1, b = (g.s1 << 1) ^ 1;
                if (l2 == a || l2 == b) return l2;
                if (l2 == (a ^ 1)) return make_and_1(l2, b);
                if (l2 == (b ^ 1)) return make_and_1(l2, a);
            } else if (g.op == OP_XOR) {
                int a = (g.s0 << 1) ^ inv1, b = g.s1 << 1;
                if (l2 == a) return make_and_1(a, b ^ 1);
                if (l2 == (a ^ 1)) return make_and_1(l2, b);
                if (l2 == b) return make_and_1(b, a ^ 1);
                if (l2 == (b ^ 1)) return make_and_1(l2, a);
            }
            return -1;
        }

        inline int make_and(int la, int lb) {
            if (la == 0 || lb == 0) return 0;
            if (la == 1) return lb;
            if (lb == 1) return la;
            if (la == lb) return la;
            if (la == (lb ^ 1)) return 0;
            if (use_2lvl) {
                int r = try_and_2lvl(la, lb); if (r >= 0) return r;
                r = try_and_2lvl(lb, la); if (r >= 0) return r;
            }
            int ia = la & 1, ib = lb & 1;
            int sa = la >> 1, sb = lb >> 1;
            if (ia == 0 && ib == 0) return emit_op(OP_AND, sa, sb, 0);
            if (ia == 1 && ib == 0) return emit_op(OP_ANDN, sa, sb, 0);
            if (ia == 0 && ib == 1) return emit_op(OP_ANDN, sb, sa, 0);
            return emit_op(OP_OR, sa, sb, 0) ^ 1;
        }

        inline int make_or(int la, int lb) { return make_and(la ^ 1, lb ^ 1) ^ 1; }

        inline int try_xor_2lvl(int l1, int l2) {
            if ((l1 >> 1) < sbase) return -1;
            const SimpGate& g = sgates[(l1 >> 1) - sbase];
            int inv1 = l1 & 1;
            if (g.op == OP_XOR) {
                int a = (g.s0 << 1) ^ inv1, b = g.s1 << 1;
                if (l2 == a) return b;
                if (l2 == (a ^ 1)) return b ^ 1;
                if (l2 == b) return a;
                if (l2 == (b ^ 1)) return a ^ 1;
            } else if (g.op == OP_AND && !inv1) {
                int a = g.s0 << 1, b = g.s1 << 1;
                if (l2 == a) return make_and_1(a, b ^ 1);
                if (l2 == b) return make_and_1(b, a ^ 1);
                if (l2 == (a ^ 1)) return make_and_1(a, b ^ 1) ^ 1;
                if (l2 == (b ^ 1)) return make_and_1(b, a ^ 1) ^ 1;
            }
            return -1;
        }

        inline int make_xor(int la, int lb) {
            if (la == 0) return lb;
            if (la == 1) return lb ^ 1;
            if (lb == 0) return la;
            if (lb == 1) return la ^ 1;
            if (la == lb) return 0;
            if (la == (lb ^ 1)) return 1;
            if (use_2lvl) {
                int r = try_xor_2lvl(la, lb); if (r >= 0) return r;
                r = try_xor_2lvl(lb, la); if (r >= 0) return r;
            }
            int inv = (la ^ lb) & 1;
            return emit_op(OP_XOR, la >> 1, lb >> 1, 0) ^ inv;
        }

        inline int make_mux(int ls, int la, int lb) {
            if (ls == 0) return la;
            if (ls == 1) return lb;
            if (la == lb) return la;
            if (la == (lb ^ 1)) return make_xor(ls, la);
            if (la == 0) return make_and(ls, lb);
            if (la == 1) return make_or(ls ^ 1, lb);
            if (lb == 0) return make_and(ls ^ 1, la);
            if (lb == 1) return make_or(ls, la);
            if ((ls >> 1) == (la >> 1)) return (ls == la) ? make_and(ls, lb) : make_or(ls ^ 1, lb);
            if ((ls >> 1) == (lb >> 1)) return (ls == lb) ? make_or(ls, la) : make_and(ls ^ 1, la);
            if ((la >> 1) >= sbase) {
                const SimpGate& g = sgates[(la >> 1) - sbase];
                if (g.op >= OP_MUX_NN && g.s0 == (ls >> 1)) {
                    int inv = la & 1; int ma = (g.s1 << 1) ^ inv, mb = (g.s2 << 1) ^ (inv ^ (g.op == OP_MUX_NI ? 1 : 0));
                    la = (ls & 1) ? mb : ma;
                    return make_mux(ls, la, lb);
                }
            }
            if ((lb >> 1) >= sbase) {
                const SimpGate& g = sgates[(lb >> 1) - sbase];
                if (g.op >= OP_MUX_NN && g.s0 == (ls >> 1)) {
                    int inv = lb & 1; int ma = (g.s1 << 1) ^ inv, mb = (g.s2 << 1) ^ (inv ^ (g.op == OP_MUX_NI ? 1 : 0));
                    lb = (ls & 1) ? ma : mb;
                    return make_mux(ls, la, lb);
                }
            }
            if (ls & 1) { ls ^= 1; std::swap(la, lb); }
            int inv_out2 = la & 1;
            if (inv_out2) { la ^= 1; lb ^= 1; }
            int ss = ls >> 1, sa = la >> 1, sb = lb >> 1;
            if (lb & 1) return emit_op(OP_MUX_NI, ss, sa, sb) ^ inv_out2;
            return emit_op(OP_MUX_NN, ss, sa, sb) ^ inv_out2;
        }
    };
    Builder gb{sgates, cse, sbase, (g_exp_mode & 1) != 0, use_cse};

    std::vector<uint8_t> ff_seen(F, 0);
    std::vector<int> roots;
    roots.reserve(F + O + 64);
    for (int x : c.out) roots.push_back(x);

    auto bind_collapsed_rf_gate = [&](int cg) -> bool {
        if (!rfd.active) return false;
        const RFDetectNode& tn = rfd.gate_tag[cg];
        if (tn.port_idx < 0 || tn.depth < rf_min_d) return false;
        raw_g[cg].vis = 2;
        int id = (int)rf_outs.size();
        rf_outs.push_back({tn.port_idx, tn.depth, tn.base, tn.bit});
        raw_g[cg].in0 = (s_rf_base + id) << 1;
        if (!port_roots_pushed[tn.port_idx]) {
            port_roots_pushed[tn.port_idx] = 1;
            for (int sel : rfd.port_sels[tn.port_idx]) roots.push_back(sel);
        }
        if (!rf_ffs_pushed) {
            rf_ffs_pushed = true;
            if (rfd.write_active) {
                for (const auto& wp : rfd.wports) {
                    roots.push_back(wp.we_sig);
                    for (int a : wp.addr_sigs) roots.push_back(a);
                    for (int d : wp.data_sigs) roots.push_back(d);
                }
                for (int f : rfd.ff_orig_flat) ff_seen[f] = 1;
            } else {
                for (int f : rfd.ff_orig_flat) roots.push_back(ff_base + f);
            }
        }
        return true;
    };

    // Fast eager-mark skip-done DFS: never pushes duplicates, skips < gate_base & vis!=0 without stack churn!
    std::vector<uint32_t> dfs_g;
    dfs_g.reserve(8192);

    auto eval_raw_gate = [&](int g, const RawG& node) {
        raw_g[g].vis = 2;
        uint8_t t = node.type;
        int la = get_remap(node.in0);
        int lb = (t != 6) ? get_remap(node.in1) : 0;
        int lc = (t == 7) ? get_remap(node.in2) : 0;
        int res = 0;
        switch (t) {
            case 0: res = gb.make_and(la, lb); break;
            case 1: res = gb.make_or(la, lb); break;
            case 2: res = gb.make_xor(la, lb); break;
            case 3: res = gb.make_and(la, lb) ^ 1; break;
            case 4: res = gb.make_or(la, lb) ^ 1; break;
            case 5: res = gb.make_xor(la, lb) ^ 1; break;
            case 6: res = la ^ 1; break;
            case 7: res = gb.make_mux(la, lb, lc); break;
        }
        raw_g[g].in0 = res;
    };

    for (size_t ri = 0; ri < roots.size(); ri++) {
        int r = roots[ri];
        if (r >= ff_base && r < gate_base) {
            int f = r - ff_base;
            if (rfd.write_active && rfd.is_rf_ff[f]) {
                if (!rf_ffs_pushed) {
                    rf_ffs_pushed = true;
                    for (const auto& wp : rfd.wports) {
                        roots.push_back(wp.we_sig);
                        for (int a : wp.addr_sigs) roots.push_back(a);
                        for (int d : wp.data_sigs) roots.push_back(d);
                    }
                    for (int f2 : rfd.ff_orig_flat) ff_seen[f2] = 1;
                }
            } else if (!ff_seen[f]) { ff_seen[f] = 1; roots.push_back(c.d[f]); }
            continue;
        }
        if (r < gate_base) continue;
        int rg = r - gate_base;
        if (raw_g[rg].vis) continue;
        if (bind_collapsed_rf_gate(rg)) continue;
        raw_g[rg].vis = 1;
        dfs_g.push_back((uint32_t)rg << 2);
        while (!dfs_g.empty()) {
            uint32_t top = dfs_g.back();
            int g = (int)(top >> 2);
            uint32_t st = top & 3u;
            const RawG node = raw_g[g];
            uint32_t max_st = (node.type == 6) ? 1u : ((node.type == 7) ? 3u : 2u);
            int push_cg = -1;
            while (st < max_st) {
                int ch = (st == 0u) ? node.in0 : (st == 1u ? node.in1 : node.in2);
                st++;
                if (ch >= gate_base) {
                    int cg = ch - gate_base;
                    if (!raw_g[cg].vis && !bind_collapsed_rf_gate(cg)) {
                        push_cg = cg;
                        break;
                    }
                } else if (ch >= ff_base) {
                    int cf = ch - ff_base;
                    if (rfd.write_active && rfd.is_rf_ff[cf]) {
                        if (!rf_ffs_pushed) {
                            rf_ffs_pushed = true;
                            for (const auto& wp : rfd.wports) {
                                roots.push_back(wp.we_sig);
                                for (int a : wp.addr_sigs) roots.push_back(a);
                                for (int d : wp.data_sigs) roots.push_back(d);
                            }
                            for (int f2 : rfd.ff_orig_flat) ff_seen[f2] = 1;
                        }
                    } else if (!ff_seen[cf]) { ff_seen[cf] = 1; roots.push_back(c.d[cf]); }
                }
            }
            if (push_cg >= 0) {
                dfs_g.back() = ((uint32_t)g << 2) | st;
                _mm_prefetch((const char*)&raw_g[push_cg], _MM_HINT_T0);
                raw_g[push_cg].vis = 1;
                dfs_g.push_back((uint32_t)push_cg << 2);
            } else {
                dfs_g.pop_back();
                eval_raw_gate(g, node);
            }
        }
    }

        // 1.5 Conditional seqConstFF + fast fold (when g_exp_mode & 128)
    std::vector<int> d_lit(F), out_lit(O);
    for (int f = 0; f < F; f++) d_lit[f] = get_remap(c.d[f]);
    for (int j = 0; j < O; j++) out_lit[j] = get_remap(c.out[j]);
    std::vector<uint8_t> ff_nonconst(F, 0);

    if ((g_exp_mode & 128) && !rfd.active && F >= 64) {
        auto run_seqconst = [&]() -> int {
            std::vector<uint8_t> sig_val(sbase + sgates.size(), 2);
            int cur_const = F;
            const int min_keep = std::max(128, F / 16);
            for (int it = 0; it < 16; it++) {
                memset(sig_val.data(), 2, sig_val.size());
                sig_val[0] = 0;
                for (int f = 0; f < F; f++) if (!ff_nonconst[f]) sig_val[1 + I + f] = 0;
                for (size_t k = 0; k < sgates.size(); k++) {
                    const SimpGate& g = sgates[k];
                    uint8_t v0 = sig_val[g.s0], v1 = sig_val[g.s1], v2 = (g.op >= OP_MUX_NN) ? sig_val[g.s2] : 2;
                    uint8_t r = 2;
                    if (g.op == OP_AND) { if (v0 == 0 || v1 == 0) r = 0; else if (v0 == 1 && v1 == 1) r = 1; }
                    else if (g.op == OP_OR) { if (v0 == 1 || v1 == 1) r = 1; else if (v0 == 0 && v1 == 0) r = 0; }
                    else if (g.op == OP_XOR) { if (v0 < 2 && v1 < 2) r = v0 ^ v1; }
                    else if (g.op == OP_ANDN) { if (v0 == 1 || v1 == 0) r = 0; else if (v0 == 0 && v1 == 1) r = 1; }
                    else if (g.op == OP_MUX_NN) { if (v0 == 0) r = v1; else if (v0 == 1) r = v2; else if (v1 < 2 && v1 == v2) r = v1; }
                    else if (g.op == OP_MUX_NI) { if (v0 == 0) r = v1; else if (v0 == 1 && v2 < 2) r = v2 ^ 1; else if (v1 < 2 && v2 < 2 && v1 == (v2 ^ 1)) r = v1; }
                    sig_val[sbase + k] = r;
                }
                int newly = 0;
                for (int f = 0; f < F; f++) {
                    if (ff_nonconst[f]) continue;
                    uint8_t sv = sig_val[d_lit[f] >> 1];
                    uint8_t dv = (sv < 2) ? (uint8_t)(sv ^ (d_lit[f] & 1)) : 2;
                    if (dv != 0) { ff_nonconst[f] = 1; newly++; }
                }
                cur_const -= newly;
                if (newly == 0 || cur_const <= min_keep) break;
            }
            return cur_const;
        };

        int sc0 = run_seqconst();
        if (sc0 > std::max(128, F / 16)) {
            static const uint64_t BASIS[6] = {
                0xAAAAAAAAAAAAAAAAULL, 0xCCCCCCCCCCCCCCCCULL, 0xF0F0F0F0F0F0F0F0ULL,
                0xFF00FF00FF00FF00ULL, 0xFFFF0000FFFF0000ULL, 0xFFFFFFFF00000000ULL
            };
            auto rebuild_const = [&](bool with_cut6) {
                std::vector<uint8_t> live(sbase + sgates.size(), 0);
                std::vector<int> q; q.reserve(4096);
                for (int x : out_lit) if ((x >> 1) > 0 && !live[x >> 1]) { live[x >> 1] = 1; q.push_back(x >> 1); }
                while (!q.empty()) {
                    int s = q.back(); q.pop_back();
                    if (s >= sbase) {
                        const SimpGate& g = sgates[s - sbase];
                        if (g.s0 > 0 && !live[g.s0]) { live[g.s0] = 1; q.push_back(g.s0); }
                        if (g.s1 > 0 && !live[g.s1]) { live[g.s1] = 1; q.push_back(g.s1); }
                        if (g.s2 > 0 && !live[g.s2]) { live[g.s2] = 1; q.push_back(g.s2); }
                    } else if (s >= 1 + I) {
                        int f = s - (1 + I);
                        if (!ff_nonconst[f]) continue;
                        int ds = d_lit[f] >> 1;
                        if (ds > 0 && !live[ds]) { live[ds] = 1; q.push_back(ds); }
                    }
                }
                std::vector<SimpGate> old_sg = std::move(sgates);
                sgates.clear();
                sgates.reserve(old_sg.size());
                size_t live_cnt_r = 0; for (size_t k=0;k<old_sg.size();k++) if (live[sbase+k]) live_cnt_r++;
                constexpr bool fast_in2_cse = false;
                bool rc_cse = with_cut6 || fast_in2_cse;
                if (rc_cse) cse.init(live_cnt_r + 64, comp_threads);
                Builder nb{sgates, cse, sbase, true, rc_cse};
                std::vector<int> lvl;
                if (with_cut6) lvl.reserve(old_sg.size());

                auto cut6_opt = [&](int root_lit) -> int {
                    int rs = root_lit >> 1; if (rs < sbase) return root_lit;
                    int rinv = root_lit & 1;
                    int nodes[20], nn = 0, cut[10], nc = 0;
                    auto add_c = [&](int s) { if (s == 0) return; for (int i = 0; i < nc; i++) if (cut[i] == s) return; cut[nc++] = s; };
                    nodes[nn++] = rs;
                    { const SimpGate& g = sgates[rs - sbase]; add_c(g.s0); add_c(g.s1); if (g.op >= OP_MUX_NN) add_c(g.s2); }
                    constexpr int cut6_nn = 6; while (nn < cut6_nn) {
                        int bi = -1, bl = -1;
                        for (int i = 0; i < nc; i++) {
                            int cs = cut[i]; if (cs < sbase) continue;
                            int l = lvl[cs - sbase]; if (l <= bl) continue;
                            const SimpGate& cg = sgates[cs - sbase];
                            int ch[3] = {cg.s0, cg.s1, cg.op >= OP_MUX_NN ? cg.s2 : 0};
                            int kmax = cg.op >= OP_MUX_NN ? 3 : 2, extra = 0;
                            for (int k = 0; k < kmax; k++) {
                                if (ch[k] == 0) continue;
                                bool dup = false;
                                for (int j = 0; j < nc; j++) if (j != i && cut[j] == ch[k]) { dup = true; break; }
                                if (!dup) for (int m = 0; m < k; m++) if (ch[m] == ch[k]) { dup = true; break; }
                                if (!dup) extra++;
                            }
                            if (nc - 1 + extra <= 6) { bl = l; bi = i; }
                        }
                        if (bi < 0) break;
                        int cs = cut[bi]; cut[bi] = cut[--nc]; nodes[nn++] = cs;
                        const SimpGate& cg = sgates[cs - sbase]; add_c(cg.s0); add_c(cg.s1); if (cg.op >= OP_MUX_NN) add_c(cg.s2);
                    }
                    if (nn <= 1) return root_lit;
                    std::sort(nodes, nodes + nn); std::sort(cut, cut + nc);
                    uint64_t ntt[20];
                    auto gtt = [&](int s) -> uint64_t {
                        if (s == 0) return 0ULL;
                        for (int i = 0; i < nc; i++) if (cut[i] == s) return BASIS[i];
                        for (int i = 0; i < nn; i++) if (nodes[i] == s) return ntt[i];
                        return 0ULL;
                    };
                    for (int i = 0; i < nn; i++) {
                        const SimpGate& g = sgates[nodes[i] - sbase]; uint64_t a = gtt(g.s0), bv = gtt(g.s1), r = 0;
                        switch (g.op) {
                            case OP_AND: r = a & bv; break; case OP_OR: r = a | bv; break;
                            case OP_XOR: r = a ^ bv; break; case OP_ANDN: r = (~a) & bv; break;
                            case OP_MUX_NN: { uint64_t z = gtt(g.s2); r = (a & z) | ((~a) & bv); break; }
                            case OP_MUX_NI: { uint64_t z = gtt(g.s2); r = (a & ~z) | ((~a) & bv); break; }
                        }
                        ntt[i] = r;
                    }
                    uint64_t rtt = ntt[nn - 1] ^ (rinv ? ~0ULL : 0ULL);
                    if (rtt == 0ULL) return 0; if (rtt == ~0ULL) return 1;
                    for (int i = 0; i < nc; i++) { if (rtt == BASIS[i]) return cut[i] << 1; if (rtt == ~BASIS[i]) return (cut[i] << 1) ^ 1; }
                    for (int i = 0; i < nn - 1; i++) { if (rtt == ntt[i]) return nodes[i] << 1; if (rtt == ~ntt[i]) return (nodes[i] << 1) ^ 1; }
                    int sup[6], nsup = 0;
                    for (int i = 0; i < nc; i++) if (((rtt ^ (rtt >> (1ULL << i))) & (~BASIS[i])) != 0) sup[nsup++] = i;
                    if (nsup == 2) {
                        int i0 = sup[0], i1 = sup[1];
                        int code = ((rtt >> 0) & 1) | (((rtt >> (1 << i0)) & 1) << 1) | (((rtt >> (1 << i1)) & 1) << 2) | (((rtt >> ((1 << i0) | (1 << i1))) & 1) << 3);
                        int la = cut[i0] << 1, lb = cut[i1] << 1;
                        switch (code) {
                            case 0x8: return nb.make_and(la, lb); case 0x7: return nb.make_and(la, lb) ^ 1;
                            case 0xE: return nb.make_or(la, lb);  case 0x1: return nb.make_or(la, lb) ^ 1;
                            case 0x6: return nb.make_xor(la, lb); case 0x9: return nb.make_xor(la, lb) ^ 1;
                            case 0x4: return nb.make_and(la ^ 1, lb); case 0xB: return nb.make_and(la ^ 1, lb) ^ 1;
                            case 0x2: return nb.make_and(la, lb ^ 1); case 0xD: return nb.make_and(la, lb ^ 1) ^ 1;
                        }
                    }
                    return root_lit;
                };

                std::vector<int> slit(sbase + old_sg.size(), 0);
                for (int i = 1; i <= I; i++) slit[i] = i << 1;
                for (int f = 0; f < F; f++) slit[1 + I + f] = ff_nonconst[f] ? ((1 + I + f) << 1) : 0;
                for (size_t k = 0; k < old_sg.size(); k++) {
                    if (!live[sbase + k]) continue;
                    const SimpGate& g = old_sg[k];
                    int l0 = slit[g.s0], l1 = slit[g.s1], l2 = (g.op >= OP_MUX_NN) ? slit[g.s2] : 0;
                    int res = 0;
                    switch (g.op) {
                        case OP_AND: res = nb.make_and(l0, l1); break;
                        case OP_OR: res = nb.make_or(l0, l1); break;
                        case OP_XOR: res = nb.make_xor(l0, l1); break;
                        case OP_ANDN: res = nb.make_and(l0 ^ 1, l1); break;
                        case OP_MUX_NN: res = nb.make_mux(l0, l1, l2); break;
                        case OP_MUX_NI: res = nb.make_mux(l0, l1, l2 ^ 1); break;
                    }
                    if (with_cut6 && (res >> 1) >= sbase) {
                        while (lvl.size() < sgates.size()) {
                            const SimpGate& ngs = sgates[lvl.size()];
                            int l = 0;
                            if (ngs.s0 >= sbase) l = std::max(l, lvl[ngs.s0 - sbase] + 1);
                            if (ngs.s1 >= sbase) l = std::max(l, lvl[ngs.s1 - sbase] + 1);
                            if (ngs.s2 >= sbase) l = std::max(l, lvl[ngs.s2 - sbase] + 1);
                            lvl.push_back(l);
                        }
                        res = cut6_opt(res);
                    }
                    slit[sbase + k] = res;
                }
                auto apply = [&](int lit) -> int {
                    int s = lit >> 1;
                    return (s >= sbase) ? (slit[s] ^ (lit & 1)) : ((s >= 1 + I && !ff_nonconst[s - (1 + I)]) ? (lit & 1) : lit);
                };
                for (int f = 0; f < F; f++) d_lit[f] = ff_nonconst[f] ? apply(d_lit[f]) : 0;
                for (int j = 0; j < O; j++) out_lit[j] = apply(out_lit[j]);
            };
            rebuild_const(false);
        } else {
            // Even without massive threshold, zero out only provably 0 FFs cleanly via ff_nonconst=1 reset!
            std::fill(ff_nonconst.begin(), ff_nonconst.end(), 1);
        }
    } else {
        std::fill(ff_nonconst.begin(), ff_nonconst.end(), 1);
    }

        // 2. COI2
    const int SG = (int)sgates.size();
    const int total_simp = sbase + SG;
    std::vector<uint8_t> live_s(total_simp, 0);
    std::vector<uint8_t> rf_ff_direct_read(F, 0);
    std::vector<int> stk;
    stk.reserve(4096);
    auto push_direct = [&](int s) {
        if (s >= 1 + I && s < 1 + I + F && rfd.active && rfd.is_rf_ff[s - (1 + I)]) rf_ff_direct_read[s - (1 + I)] = 1;
        if (s > 0 && !live_s[s]) { live_s[s] = 1; stk.push_back(s); }
    };
    for (int x : out_lit) push_direct(x >> 1);
    bool rf_live_ffs_marked = false;
    std::vector<uint8_t> port_live_marked(rfd.port_sels.size(), 0);
    auto mark_rf_all = [&]() {
        if (rf_live_ffs_marked) return;
        rf_live_ffs_marked = true;
        if (rfd.write_active) {
            for (const auto& wp : rfd.wports) {
                push_direct(get_remap(wp.we_sig) >> 1);
                for (int a : wp.addr_sigs) push_direct(get_remap(a) >> 1);
                for (int d : wp.data_sigs) push_direct(get_remap(d) >> 1);
            }
        }
        for (int f : rfd.ff_orig_flat) {
            int sf = 1 + I + f;
            if (!live_s[sf]) { live_s[sf] = 1; stk.push_back(sf); }
        }
    };
    while (!stk.empty()) {
        int s = stk.back();
        stk.pop_back();
        if (s >= sbase) {
            const SimpGate& sg = sgates[s - sbase];
            push_direct(sg.s0); push_direct(sg.s1); push_direct(sg.s2);
        } else if (s >= s_rf_base) {
            int pid = rf_outs[s - s_rf_base].port_idx;
            if (!port_live_marked[pid]) {
                port_live_marked[pid] = 1;
                for (int sel : rfd.port_sels[pid]) push_direct(get_remap(sel) >> 1);
            }
            mark_rf_all();
        } else if (s >= 1 + I) {
            int f = s - (1 + I);
            if (rfd.write_active && rfd.is_rf_ff[f]) { mark_rf_all(); continue; }
            if (!ff_nonconst[f]) continue;
            push_direct(d_lit[f] >> 1);
        }
    }

        // 3. Streamlined Macro-op fusion (single sg_meta array, no xor_pair_and, no rep_has_macro) + fast eager DFS!
    std::vector<uint32_t> sg_meta(SG, 0); // low 29b = g_uses, bit 29 = pinned_ext, bit 30 = consumed
    constexpr uint32_t PIN_BIT = 1u << 29;
    constexpr uint32_t CONS_BIT = 1u << 30;
    constexpr uint32_t USE_MASK = (1u << 29) - 1u;

    int live_xor_cnt = 0, live_and_cnt = 0;
    for (int k = 0; k < SG; k++) {
        if (!live_s[sbase + k]) continue;
        const SimpGate& sg = sgates[k];
        if (sg.s0 >= sbase) sg_meta[sg.s0 - sbase]++;
        if (sg.s1 >= sbase) sg_meta[sg.s1 - sbase]++;
        if (sg.s2 >= sbase) sg_meta[sg.s2 - sbase]++;
        if (sg.op == OP_XOR) live_xor_cnt++;
        else if (sg.op == OP_AND) live_and_cnt++;
    }
    for (int x : out_lit) { int os = x >> 1; if (os >= sbase) sg_meta[os - sbase] |= PIN_BIT; }
    for (int f = 0; f < F; f++) {
        if (!live_s[1 + I + f] || (rfd.write_active && rfd.is_rf_ff[f])) continue;
        int ds = d_lit[f] >> 1;
        if (ds >= sbase) sg_meta[ds - sbase] |= PIN_BIT;
    }

    struct MacroNode {
        uint8_t op;
        int s0, s1, s2;
        int out0_sg;
        int out1_sg;
    };
    struct PendingMacro { int rep_k; uint8_t op; int out0, out1, s0, s1, s2; };
    std::vector<PendingMacro> pmacros;

    if ((g_exp_mode & 16) && live_xor_cnt >= 64 && live_and_cnt >= 64 && total_simp < (1 << 20)) {
        auto mk_ab = [](int a, int b) -> uint64_t {
            if (a > b) std::swap(a, b);
            return ((uint64_t)(uint32_t)a << 44) | ((uint64_t)(uint32_t)b << 24);
        };
        auto h64 = [](uint64_t v) -> uint64_t {
            v *= 0x9E3779B97F4A7C15ULL; return v ^ (v >> 30);
        };
        const int n_sh = (live_xor_cnt >= 4096) ? comp_threads : 1;
        int sh_p2 = 1; while (sh_p2 * 2 <= n_sh) sh_p2 *= 2;
        const uint32_t sh_mask = (uint32_t)(sh_p2 - 1);
        struct ShardItem { uint64_t entry; uint32_t hv; };
        std::vector<std::vector<ShardItem>> x_bkt(sh_p2 * sh_p2), a_bkt(sh_p2 * sh_p2);
        std::vector<std::vector<std::pair<int, int>>> ha_loc(sh_p2);
        std::vector<std::vector<int>> or_loc(sh_p2);
        #pragma omp parallel num_threads(sh_p2) if(sh_p2 > 1)
        {
            int tid = (sh_p2 > 1) ? omp_get_thread_num() : 0;
            int beg = (int)(((int64_t)tid * SG) / sh_p2);
            int end = (int)(((int64_t)(tid + 1) * SG) / sh_p2);
            auto& lor = or_loc[tid];
            for (int k = beg; k < end; k++) {
                if (!live_s[sbase + k]) continue;
                const SimpGate& sg = sgates[k];
                if (sg.op == OP_XOR) {
                    uint64_t ab = mk_ab(sg.s0, sg.s1);
                    uint64_t hv = h64(ab);
                    int sh = (int)((uint32_t)(hv >> 32) & sh_mask);
                    x_bkt[tid * sh_p2 + sh].push_back({ab | (uint64_t)(uint32_t)(k + 1), (uint32_t)hv});
                } else if (sg.op == OP_AND) {
                    uint64_t ab = mk_ab(sg.s0, sg.s1);
                    uint64_t hv = h64(ab);
                    int sh = (int)((uint32_t)(hv >> 32) & sh_mask);
                    a_bkt[tid * sh_p2 + sh].push_back({ab | (uint64_t)(uint32_t)k, (uint32_t)hv});
                } else if (sg.op == OP_OR && sg.s0 >= sbase && sg.s1 >= sbase) {
                    lor.push_back(k);
                }
            }
            #pragma omp barrier
            size_t cnt_x = 0, cnt_a = 0;
            for (int t2 = 0; t2 < sh_p2; t2++) {
                cnt_x += x_bkt[t2 * sh_p2 + tid].size();
                cnt_a += a_bkt[t2 * sh_p2 + tid].size();
            }
            if (cnt_x > 0 && cnt_a > 0) {
                size_t cap = 64; while (cap < cnt_x * 2 + 16) cap <<= 1;
                uint32_t mask = (uint32_t)(cap - 1);
                std::vector<uint64_t> lxtab(cap, 0ULL);
                for (int t2 = 0; t2 < sh_p2; t2++) {
                    for (const auto& it : x_bkt[t2 * sh_p2 + tid]) {
                        uint32_t pos = it.hv & mask;
                        while (lxtab[pos] != 0ULL) pos = (pos + 1) & mask;
                        lxtab[pos] = it.entry;
                    }
                }
                auto& lha = ha_loc[tid];
                lha.reserve(cnt_a);
                for (int t2 = 0; t2 < sh_p2; t2++) {
                    for (const auto& it : a_bkt[t2 * sh_p2 + tid]) {
                        uint64_t ab = it.entry & ~0xFFFFFFULL;
                        int ak = (int)(it.entry & 0xFFFFFFULL);
                        uint32_t pos = it.hv & mask;
                        while (true) {
                            uint64_t e = lxtab[pos];
                            if (e == 0ULL) break;
                            if ((e & ~0xFFFFFFULL) == ab) {
                                lha.push_back({ak, (int)(e & 0xFFFFFFULL) - 1});
                                break;
                            }
                            pos = (pos + 1) & mask;
                        }
                    }
                }
            }
        }
        size_t tot_ha = 0; for (int i = 0; i < sh_p2; i++) tot_ha += ha_loc[i].size();
        constexpr size_t ha_thresh = 512u;
        if (tot_ha >= ha_thresh) {
            std::unique_ptr<int[]> and_pair_xor(new int[SG]);
            #pragma omp parallel for schedule(static) num_threads(sh_p2) if(sh_p2 > 1)
            for (int k = 0; k < SG; k++) and_pair_xor[k] = -1;
            std::vector<int> ha_ands;
            ha_ands.reserve(tot_ha);
            for (int i = 0; i < sh_p2; i++) {
                for (auto [ak, xk] : ha_loc[i]) {
                    and_pair_xor[ak] = xk;
                    ha_ands.push_back(ak);
                }
            }
            if (sh_p2 > 1) std::sort(ha_ands.begin(), ha_ands.end());
            pmacros.reserve(ha_ands.size());
            for (int t_or = 0; t_or < sh_p2; t_or++) for (int k : or_loc[t_or]) {
                if (sg_meta[k] & CONS_BIT) continue;
                const SimpGate& og = sgates[k];
                int c1k = og.s0 - sbase, c2k = og.s1 - sbase;
                if (c1k == c2k) continue;
                for (int sw = 0; sw < 2; sw++) {
                    int ck1 = sw ? c2k : c1k;
                    int ck2 = sw ? c1k : c2k;
                    if ((sg_meta[ck1] & (CONS_BIT | PIN_BIT | USE_MASK)) != 1u) continue;
                    if ((sg_meta[ck2] & (CONS_BIT | PIN_BIT | USE_MASK)) != 1u) continue;
                    int x1k = and_pair_xor[ck1];
                    int sumk = and_pair_xor[ck2];
                    if (x1k < 0 || sumk < 0 || (sg_meta[x1k] & CONS_BIT) || (sg_meta[sumk] & CONS_BIT)) continue;
                    if ((sg_meta[x1k] & (PIN_BIT | USE_MASK)) != 2u) continue;
                    const SimpGate& g_c1 = sgates[ck1];
                    const SimpGate& g_c2 = sgates[ck2];
                    int x1_sig = sbase + x1k;
                    if (g_c2.s0 != x1_sig && g_c2.s1 != x1_sig) continue;
                    int cin = (g_c2.s0 == x1_sig) ? g_c2.s1 : g_c2.s0;
                    if (cin == x1_sig) continue;
                    int min_out_k = std::min(sumk, k);
                    if (g_c1.s0 >= sbase + min_out_k || g_c1.s1 >= sbase + min_out_k || cin >= sbase + min_out_k) continue;

                    sg_meta[ck1] |= CONS_BIT; sg_meta[ck2] |= CONS_BIT; sg_meta[x1k] |= CONS_BIT;
                    sg_meta[sumk] |= CONS_BIT; sg_meta[k] |= CONS_BIT;
                    pmacros.push_back({min_out_k, OP_FA, sumk, k, g_c1.s0, g_c1.s1, cin});
                    break;
                }
            }
            for (int ak : ha_ands) {
                if (sg_meta[ak] & CONS_BIT) continue;
                int xk = and_pair_xor[ak];
                if (sg_meta[xk] & CONS_BIT) continue;
                sg_meta[xk] |= CONS_BIT; sg_meta[ak] |= CONS_BIT;
                const SimpGate& xg = sgates[xk];
                pmacros.push_back({std::min(xk, ak), OP_HA, xk, ak, xg.s0, xg.s1, 0});
            }
            std::sort(pmacros.begin(), pmacros.end(), [](const PendingMacro& a, const PendingMacro& b) {
                return a.rep_k < b.rep_k;
            });
        }
    }

    if (g_exp_mode & 256) {
        // Contract remaining single-fanout unpinned 2-input gates into OP3 nodes (`u` absorbs child `t`!)
        // Walk k = 0 .. SG - 1 in topo order: if sgates[k] is unconsumed and <= OP_ANDN, check its left/right child!
        // Note: if `u` absorbs `t`, `t` is marked CONS_BIT and `u` is marked CONS_BIT (so a chain of 3 does `A->B`, keeping `B` separate from `C`, OR wait: B was already absorbed or absorbed A, so B isn't eligible to be absorbed into C!).
        std::vector<PendingMacro> op3_macros;
        op3_macros.reserve(SG / 3);
        for (int k = 0; k < SG; k++) {
            if (!live_s[sbase + k] || (sg_meta[k] & CONS_BIT)) continue;
            const SimpGate& u = sgates[k];
            if (u.op > OP_ANDN) continue;
            // Check candidates t0 = u.s0 - sbase, t1 = u.s1 - sbase (must be unconsumed, unpinned, use_cnt==1, op<=OP_ANDN)
            auto can_abs = [&](int sig) -> int {
                if (sig < sbase) return -1;
                int tk = sig - sbase;
                if ((sg_meta[tk] & (CONS_BIT | PIN_BIT | USE_MASK)) != 1u) return -1;
                if (sgates[tk].op > OP_ANDN) return -1;
                return tk;
            };
            int t0 = can_abs(u.s0), t1 = can_abs(u.s1);
            int tk = -1;
            bool t_is_left = true;
            if (t0 >= 0 && t1 >= 0) {
                // Prefer absorbing t0 (or whichever is higher index -> fresher!)
                if (t0 >= t1) { tk = t0; t_is_left = true; }
                else { tk = t1; t_is_left = false; }
            } else if (t0 >= 0) { tk = t0; t_is_left = true; }
            else if (t1 >= 0) { tk = t1; t_is_left = false; }
            if (tk < 0) continue;

            const SimpGate& tg = sgates[tk];
            int other_s = t_is_left ? u.s1 : u.s0;
            uint8_t opA = tg.op;
            uint8_t opB = u.op;
            if (u.op == OP_ANDN) {
                opB = t_is_left ? 3 /* (~t)&other */ : 4 /* (~other)&t */;
            }
            uint8_t macro_op = (uint8_t)(OP_3_BASE + opA * 5 + opB);
            sg_meta[tk] |= CONS_BIT;
            sg_meta[k] |= CONS_BIT; // mark `u` consumed so `u` isn't also emitted as a single gate (nor absorbed again)!
            op3_macros.push_back({k, macro_op, k, -1, tg.s0, tg.s1, other_s});
        }
        if (!op3_macros.empty()) {
            size_t old_sz = pmacros.size();
            pmacros.insert(pmacros.end(), op3_macros.begin(), op3_macros.end());
            std::inplace_merge(pmacros.begin(), pmacros.begin() + old_sz, pmacros.end(),
                               [](const PendingMacro& a, const PendingMacro& b) { return a.rep_k < b.rep_k; });
        }
    }

    std::vector<MacroNode> mnodes;
    mnodes.reserve(SG);
    std::vector<int> sgate_macro(SG, -1);
    std::vector<uint8_t> sgate_port(SG, 0);
    std::vector<int> m_lvl;
    m_lvl.reserve(SG);

    size_t pm_idx = 0, pm_n = pmacros.size();
    for (int k = 0; k < SG; k++) {
        if (!live_s[sbase + k]) continue;
        int mid = (int)mnodes.size();
        MacroNode mn;
        if (pm_idx < pm_n && pmacros[pm_idx].rep_k == k) {
            const PendingMacro& pm = pmacros[pm_idx++];
            mn = {pm.op, pm.s0, pm.s1, pm.s2, pm.out0, pm.out1};
            sgate_macro[pm.out0] = mid; sgate_port[pm.out0] = 0;
            if (pm.out1 >= 0) { sgate_macro[pm.out1] = mid; sgate_port[pm.out1] = 1; }
        } else if (!(sg_meta[k] & CONS_BIT)) {
            const SimpGate& sg = sgates[k];
            mn = {sg.op, sg.s0, sg.s1, sg.s2, k, -1};
            sgate_macro[k] = mid; sgate_port[k] = 0;
        } else {
            continue;
        }
        int l = 0;
        if (mn.s0 >= sbase) l = std::max(l, m_lvl[sgate_macro[mn.s0 - sbase]] + 1);
        if (mn.s1 >= sbase) l = std::max(l, m_lvl[sgate_macro[mn.s1 - sbase]] + 1);
        if (mn.s2 >= sbase) l = std::max(l, m_lvl[sgate_macro[mn.s2 - sbase]] + 1);
        mnodes.push_back(mn);
        m_lvl.push_back(l);
    }

    const int NM = (int)mnodes.size();
    std::vector<int> m_order;
    m_order.reserve(NM);

    std::vector<std::pair<int, int>> sinks;
    sinks.reserve(F + O);
    for (int f = 0; f < F; f++) {
        if (!live_s[1 + I + f] || (rfd.write_active && rfd.is_rf_ff[f])) continue;
        int ds = d_lit[f] >> 1;
        if (ds >= sbase) { int m = sgate_macro[ds - sbase]; sinks.push_back({m_lvl[m], m}); }
    }
    for (int x : out_lit) {
        int os = x >> 1;
        if (os >= sbase) { int m = sgate_macro[os - sbase]; sinks.push_back({m_lvl[m], m}); }
    }
    int smode = g_seg_gates;
    
    std::vector<int> su_regs;
    if (smode == 3 || smode == 4 || smode == 5 || smode == 12) {
        int fan_lim = (smode == 12) ? 1 : ((smode == 5) ? 2 : 4);
        std::vector<int> m_uses(NM, 0);
        for (int m = 0; m < NM; m++) {
            const MacroNode& mn = mnodes[m];
            if (mn.s0 >= sbase) m_uses[sgate_macro[mn.s0 - sbase]]++;
            if (mn.s1 >= sbase) m_uses[sgate_macro[mn.s1 - sbase]]++;
            if (mn.s2 >= sbase) m_uses[sgate_macro[mn.s2 - sbase]]++;
        }
        std::vector<int> dsu(NM);
        for (int m = 0; m < NM; m++) dsu[m] = m;
        auto find_dsu = [&](int x) { while (dsu[x] != x) { dsu[x] = dsu[dsu[x]]; x = dsu[x]; } return x; };
        auto unite_dsu = [&](int a, int b) { int ra = find_dsu(a), rb = find_dsu(b); if (ra != rb) { if (ra < rb) dsu[rb] = ra; else dsu[ra] = rb; } };
        for (int m = 0; m < NM; m++) {
            const MacroNode& mn = mnodes[m];
            if (smode == 12) {
                if (mn.op != OP_FA && mn.op != OP_HA) continue;
            }
            if (mn.s0 >= sbase) { int c0 = sgate_macro[mn.s0 - sbase]; if (m_uses[c0] <= fan_lim) unite_dsu(m, c0); }
            if (mn.s1 >= sbase) { int c1 = sgate_macro[mn.s1 - sbase]; if (m_uses[c1] <= fan_lim) unite_dsu(m, c1); }
            if (mn.s2 >= sbase) { int c2 = sgate_macro[mn.s2 - sbase]; if (m_uses[c2] <= fan_lim) unite_dsu(m, c2); }
        }
        if (smode != 4) {
            su_regs.assign(NM, 1);
            for (int m = 0; m < NM; m++) {
                const MacroNode& mn = mnodes[m];
                int cs[3], ncs = 0;
                if (mn.s0 >= sbase) cs[ncs++] = su_regs[sgate_macro[mn.s0 - sbase]];
                if (mn.s1 >= sbase) cs[ncs++] = su_regs[sgate_macro[mn.s1 - sbase]];
                if (mn.s2 >= sbase) cs[ncs++] = su_regs[sgate_macro[mn.s2 - sbase]];
                if (ncs == 1) su_regs[m] = cs[0];
                else if (ncs == 2) su_regs[m] = (cs[0] == cs[1]) ? (cs[0] + 1) : std::max(cs[0], cs[1]);
                else if (ncs == 3) {
                    if (cs[0] < cs[1]) std::swap(cs[0], cs[1]); if (cs[1] < cs[2]) std::swap(cs[1], cs[2]); if (cs[0] < cs[1]) std::swap(cs[0], cs[1]);
                    su_regs[m] = std::max({cs[0], cs[1] + 1, cs[2] + 2});
                }
            }
        }
        for (auto& sk : sinks) sk.first = find_dsu(sk.second);
        std::sort(sinks.begin(), sinks.end(), [&](const auto& a, const auto& b) {
            if (a.first != b.first) return a.first < b.first;
            return m_lvl[a.second] > m_lvl[b.second];
        });
    } else if (smode == 1 || smode == 13) {
        std::sort(sinks.begin(), sinks.end(), [](const auto& a, const auto& b){ return a > b; });
    } else if (smode == 2) {
    } else {
        std::sort(sinks.begin(), sinks.end());
    }

    if (smode == 101) {
        constexpr int kill_min = 2;
        constexpr int dfs_asc = 1;
        std::vector<int> m_indeg(NM, 0), m_outdeg(NM, 0), ch_arr(NM * 3, -1);
        for (int m = 0; m < NM; m++) {
            const MacroNode& mn = mnodes[m];
            int ps[3], np = 0;
            if (mn.s0 >= sbase) ps[np++] = sgate_macro[mn.s0 - sbase];
            if (mn.s1 >= sbase) { int p1 = sgate_macro[mn.s1 - sbase]; if (np == 0 || ps[0] != p1) ps[np++] = p1; }
            if (mn.s2 >= sbase) { int p2 = sgate_macro[mn.s2 - sbase]; if (np == 0 || (ps[0] != p2 && (np < 2 || ps[1] != p2))) ps[np++] = p2; }
            m_indeg[m] = np;
            for (int j = 0; j < np; j++) { m_outdeg[ps[j]]++; ch_arr[m * 3 + j] = ps[j]; }
        }
        std::vector<int> m_head(NM + 1, 0);
        for (int m = 0; m < NM; m++) m_head[m + 1] = m_head[m] + m_outdeg[m];
        std::vector<int> m_adj(m_head[NM]);
        { std::vector<int> cur = m_head; for (int m = 0; m < NM; m++) for (int j = 0; j < m_indeg[m]; j++) m_adj[cur[ch_arr[m * 3 + j]]++] = m; }
        std::vector<int> rem_u = m_outdeg;
        for (auto [l, m] : sinks) rem_u[m]++;
        // flags: 1=done, 2=in_stk, 4=queued
        std::vector<uint8_t> m_flags(NM, 0);
        std::vector<int> kill_q; kill_q.reserve(4096);
        auto emit_node = [&](int u) {
            m_flags[u] |= 1;
            m_order.push_back(u);
            for (int j = 0; j < m_indeg[u]; j++) rem_u[ch_arr[u * 3 + j]]--;
            for (int e = m_head[u]; e < m_head[u + 1]; e++) {
                int p = m_adj[e];
                if (m_flags[p] & 5) continue;
                bool all_ready = true;
                int kills = 0;
                for (int j = 0; j < m_indeg[p]; j++) {
                    int c = ch_arr[p * 3 + j];
                    if (!(m_flags[c] & 1)) { all_ready = false; break; }
                    if (rem_u[c] == 1) kills++;
                }
                if (all_ready && (kills >= kill_min || (kills >= 1 && m_outdeg[p] == 0))) {
                    m_flags[p] |= 4; kill_q.push_back(p);
                }
            }
        };
        std::vector<int> dfs; dfs.reserve(8192);
        for (auto [l, root] : sinks) {
            if (m_flags[root] & 1) continue;
            dfs.push_back(root); m_flags[root] |= 2;
            while (!dfs.empty()) {
                while (!kill_q.empty()) {
                    int p = kill_q.back(); kill_q.pop_back();
                    if (!(m_flags[p] & 1)) emit_node(p);
                }
                int u = dfs.back();
                if (m_flags[u] & 1) { dfs.pop_back(); continue; }
                int nxt = -1, best_sc = -1e9;
                for (int j = 0; j < m_indeg[u]; j++) {
                    int c = ch_arr[u * 3 + j];
                    if (!(m_flags[c] & 3)) {
                        int sc = (dfs_asc == 1) ? m_lvl[c] : ((dfs_asc == 2) ? -m_lvl[c] : (-m_outdeg[c] * 1000 + m_lvl[c]));
                        if (sc > best_sc) { best_sc = sc; nxt = c; }
                    }
                }
                if (nxt >= 0) {
                    m_flags[nxt] |= 2; dfs.push_back(nxt);
                } else {
                    dfs.pop_back();
                    emit_node(u);
                }
            }
            while (!kill_q.empty()) {
                int p = kill_q.back(); kill_q.pop_back();
                if (!(m_flags[p] & 1)) emit_node(p);
            }
        }
    } else if (smode == 10 || smode == 11) {
        // Build CSR + rem_uses on MacroNodes for dynamic min-live-cut bottom-up scheduling!
        std::vector<int> m_indeg(NM, 0), m_outdeg(NM, 0);
        std::vector<int> ch_arr(NM * 3, -1);
        for (int m = 0; m < NM; m++) {
            const MacroNode& mn = mnodes[m];
            int ps[3], np = 0;
            if (mn.s0 >= sbase) ps[np++] = sgate_macro[mn.s0 - sbase];
            if (mn.s1 >= sbase) { int p1 = sgate_macro[mn.s1 - sbase]; if (np == 0 || ps[0] != p1) ps[np++] = p1; }
            if (mn.s2 >= sbase) { int p2 = sgate_macro[mn.s2 - sbase]; if (np == 0 || (ps[0] != p2 && (np < 2 || ps[1] != p2))) ps[np++] = p2; }
            m_indeg[m] = np;
            for (int j = 0; j < np; j++) { m_outdeg[ps[j]]++; ch_arr[m * 3 + j] = ps[j]; }
        }
        std::vector<int> m_head(NM + 1, 0);
        for (int m = 0; m < NM; m++) m_head[m + 1] = m_head[m] + m_outdeg[m];
        std::vector<int> m_adj(m_head[NM]);
        {
            std::vector<int> cur = m_head;
            for (int m = 0; m < NM; m++) {
                for (int j = 0; j < m_indeg[m]; j++) m_adj[cur[ch_arr[m * 3 + j]]++] = m;
            }
        }
        std::vector<int> rem_u = m_outdeg;
        std::vector<uint8_t> end_p_m(NM, 0);
        for (auto [l, m] : sinks) end_p_m[m] = 1;
        for (int m = 0; m < NM; m++) if (end_p_m[m]) rem_u[m]++;

        std::vector<int> rem_in = m_indeg;
        std::vector<int> due(NM, 1000000000);
        for (int m = 0; m < NM; m++) {
            for (int e = m_head[m]; e < m_head[m + 1]; e++) due[m] = std::min(due[m], m_lvl[m_adj[e]]);
            if (m_head[m] == m_head[m + 1]) due[m] = m_lvl[m];
        }
        // Tiered ready queues: tier = clamp(killable_inputs, 0, 3)!
        std::vector<int> q[4];
        for (int m = 0; m < NM; m++) q[0].reserve(1024);
        auto get_tier = [&](int m) -> int {
            if (smode == 11) {
                int k = 0;
                for (int j = 0; j < m_indeg[m]; j++) if (rem_u[ch_arr[m * 3 + j]] == 1) k++;
                return std::min(3, k);
            }
            // SM=10: boost nodes whose children JUST became rem_u==1 OR dead-end sinks (rem_u==1 & out==1)!
            int k = 0;
            for (int j = 0; j < m_indeg[m]; j++) if (rem_u[ch_arr[m * 3 + j]] == 1) k++;
            if (mnodes[m].out1_sg < 0 && m_outdeg[m] <= 1 && end_p_m[m] == 0) k++; // temporary dead-end? Wait: all live gates feed something
            return std::min(3, k);
        };
        std::vector<uint8_t> in_q_tier(NM, 255);
        std::vector<int> init_r;
        for (int m = 0; m < NM; m++) if (rem_in[m] == 0) init_r.push_back(m);
        std::sort(init_r.begin(), init_r.end(), [&](int a, int b) { return due[a] > due[b]; });
        for (int m : init_r) { in_q_tier[m] = 0; q[0].push_back(m); }

        std::vector<uint8_t> done_m(NM, 0);
        while (!q[3].empty() || !q[2].empty() || !q[1].empty() || !q[0].empty()) {
            int u = -1;
            for (int tr = 3; tr >= 0; tr--) {
                while (!q[tr].empty()) {
                    int cand = q[tr].back(); q[tr].pop_back();
                    if (!done_m[cand] && in_q_tier[cand] == tr) { u = cand; break; }
                }
                if (u >= 0) break;
            }
            if (u < 0) break;
            done_m[u] = 1;
            m_order.push_back(u);
            for (int j = 0; j < m_indeg[u]; j++) {
                int c_m = ch_arr[u * 3 + j];
                if (--rem_u[c_m] == 1) {
                    // Any UNDONE READY parent of c_m just jumped a tier!
                    for (int e = m_head[c_m]; e < m_head[c_m + 1]; e++) {
                        int p = m_adj[e];
                        if (!done_m[p] && rem_in[p] == 0) {
                            int nt = get_tier(p);
                            if (nt > in_q_tier[p]) { in_q_tier[p] = (uint8_t)nt; q[nt].push_back(p); }
                        }
                    }
                }
            }
            for (int e = m_head[u]; e < m_head[u + 1]; e++) {
                int v = m_adj[e];
                if (--rem_in[v] == 0) {
                    int tr = get_tier(v);
                    in_q_tier[v] = (uint8_t)tr;
                    q[tr].push_back(v);
                }
            }
        }
    } else {
        std::vector<uint8_t> vis(NM, 0);
        std::vector<uint32_t> dfs; dfs.reserve(8192);
        for (auto [l, root] : sinks) {
            if (vis[root]) continue;
            vis[root] = 1; dfs.push_back((uint32_t)root << 2);
            while (!dfs.empty()) {
                int u = (int)(dfs.back() >> 2);
                const MacroNode& mn = mnodes[u];
                int ch[3], nc = 0;
                if (mn.s0 >= sbase) { int m0 = sgate_macro[mn.s0 - sbase]; if (!vis[m0]) ch[nc++] = m0; }
                if (mn.s1 >= sbase) { int m1 = sgate_macro[mn.s1 - sbase]; if (!vis[m1] && (nc == 0 || ch[0] != m1)) ch[nc++] = m1; }
                if (mn.s2 >= sbase) { int m2 = sgate_macro[mn.s2 - sbase]; if (!vis[m2] && (nc == 0 || (ch[0] != m2 && (nc < 2 || ch[1] != m2)))) ch[nc++] = m2; }
                if (nc >= 2) {
                    const int* score = su_regs.empty() ? m_lvl.data() : su_regs.data();
                    if (smode == 13) {
                        if (nc == 2 && score[ch[0]] > score[ch[1]]) std::swap(ch[0], ch[1]);
                        else if (nc == 3) {
                            if (score[ch[0]] > score[ch[1]]) std::swap(ch[0], ch[1]);
                            if (score[ch[1]] > score[ch[2]]) std::swap(ch[1], ch[2]);
                            if (score[ch[0]] > score[ch[1]]) std::swap(ch[0], ch[1]);
                        }
                    } else {
                        if (nc == 2 && score[ch[0]] < score[ch[1]]) std::swap(ch[0], ch[1]);
                        else if (nc == 3) {
                            if (score[ch[0]] < score[ch[1]]) std::swap(ch[0], ch[1]);
                            if (score[ch[1]] < score[ch[2]]) std::swap(ch[1], ch[2]);
                            if (score[ch[0]] < score[ch[1]]) std::swap(ch[0], ch[1]);
                        }
                    }
                }
                if (nc == 0) { dfs.pop_back(); vis[u] = 2; m_order.push_back(u); }
                else { int pm = ch[0]; vis[pm] = 1; dfs.push_back((uint32_t)pm << 2); }
            }
        }
    }

    // 4. Slot allocation
    CompiledCircuit cc;
    std::vector<int> sig_slot(total_simp, -1);
    sig_slot[0] = 0;
    int next_fixed = 2;
    for (int i = 0; i < I; i++) {
        if (live_s[1 + i]) { cc.pi_orig_idx.push_back(i); sig_slot[1 + i] = next_fixed++; }
    }
    cc.num_pi = (int)cc.pi_orig_idx.size();

    if (rfd.active && rf_live_ffs_marked) {
        cc.rf.active = true; cc.rf.N = rfd.N; cc.rf.W = rfd.W; cc.rf.D = rfd.D; cc.rf.stride_w = (rfd.W > 32) ? 2 : 1;
        const int P_orig = (int)rfd.port_sels.size();
        std::vector<int> orig_to_live_port(P_orig, -1);
        for (int p = 0; p < P_orig; p++) {
            if (!port_live_marked[p]) continue;
            orig_to_live_port[p] = (int)cc.rf.ports.size();
            RFPortRuntime pr; pr.full_sig_slot.assign(rfd.W, -1); cc.rf.ports.push_back(std::move(pr));
        }
        const int P_live = (int)cc.rf.ports.size();
        struct TmpTap { int p; uint8_t mask; uint8_t base; uint8_t bit; int sig_slot; };
        std::vector<TmpTap> tmp_taps;
        for (size_t id = 0; id < rf_outs.size(); id++) {
            if (!live_s[s_rf_base + (int)id]) continue;
            int slot = next_fixed++; sig_slot[s_rf_base + (int)id] = slot;
            const auto& sp = rf_outs[id]; int lp = orig_to_live_port[sp.port_idx];
            if (sp.depth == rfd.D && sp.base == 0) { cc.rf.ports[lp].full_sig_slot[sp.bit] = slot; cc.rf.ports[lp].has_full = true; }
            else tmp_taps.push_back({lp, (uint8_t)((1u << sp.depth) - 1u), sp.base, sp.bit, slot});
        }
        cc.num_rf_outs = next_fixed - (2 + cc.num_pi);
        std::sort(tmp_taps.begin(), tmp_taps.end(), [&](const TmpTap& a, const TmpTap& b) {
            uint8_t ha = (cc.rf.stride_w == 2) ? (a.bit >> 5) : 0;
            uint8_t hb = (cc.rf.stride_w == 2) ? (b.bit >> 5) : 0;
            if (a.p != b.p) return a.p < b.p; if (a.mask != b.mask) return a.mask < b.mask;
            if (a.base != b.base) return a.base < b.base; if (ha != hb) return ha < hb;
            return a.bit < b.bit;
        });
        cc.rf.port_grp_head.assign(P_live + 1, 0); cc.rf.grp_taps.reserve(tmp_taps.size());
        size_t ti = 0;
        for (int p = 0; p < P_live; p++) {
            cc.rf.port_grp_head[p] = (int)cc.rf.port_grps.size();
            while (ti < tmp_taps.size() && tmp_taps[ti].p == p) {
                uint8_t mk = tmp_taps[ti].mask, bs = tmp_taps[ti].base;
                uint8_t hf = (cc.rf.stride_w == 2) ? (tmp_taps[ti].bit >> 5) : 0;
                uint32_t beg = (uint32_t)cc.rf.grp_taps.size();
                while (ti < tmp_taps.size() && tmp_taps[ti].p == p && tmp_taps[ti].mask == mk && tmp_taps[ti].base == bs &&
                       ((cc.rf.stride_w == 2) ? (tmp_taps[ti].bit >> 5) : 0) == hf) {
                    cc.rf.grp_taps.push_back({tmp_taps[ti].bit, tmp_taps[ti].sig_slot}); ti++;
                }
                cc.rf.port_grps.push_back({mk, bs, hf, beg, (uint32_t)cc.rf.grp_taps.size()});
            }
        }
        cc.rf.port_grp_head[P_live] = (int)cc.rf.port_grps.size();
    }

    std::vector<int> live_ffs; live_ffs.reserve(F);
    std::vector<int> orig_ff_to_live(F, -1);
    constexpr bool opt_ff_order = true;
    if (opt_ff_order) {
        if (rfd.active && rf_live_ffs_marked) {
            // Put RF FFs FIRST in exact r*W+b contiguous order so `unp` stores sequentially across 264KB!
            for (int f : rfd.ff_orig_flat) {
                if (live_s[1 + I + f] && orig_ff_to_live[f] < 0) {
                    orig_ff_to_live[f] = (int)live_ffs.size();
                    live_ffs.push_back(f);
                    sig_slot[1 + I + f] = next_fixed++;
                }
            }
        }
        // Order remaining FFs by first-use in m_order so co-used FFs share L1D cache lines!
        for (int m : m_order) {
            const MacroNode& mn = mnodes[m];
            int ss[3] = {mn.s0, mn.s1, mn.s2};
            for (int s : ss) {
                if (s >= 1 + I && s < 1 + I + F) {
                    int f = s - (1 + I);
                    if (live_s[s] && orig_ff_to_live[f] < 0) {
                        orig_ff_to_live[f] = (int)live_ffs.size();
                        live_ffs.push_back(f);
                        sig_slot[s] = next_fixed++;
                    }
                }
            }
        }
        for (int f = 0; f < F; f++) {
            if (live_s[1 + I + f] && orig_ff_to_live[f] < 0) {
                orig_ff_to_live[f] = (int)live_ffs.size();
                live_ffs.push_back(f);
                sig_slot[1 + I + f] = next_fixed++;
            }
        }
    } else {
        for (int f = 0; f < F; f++) {
            if (live_s[1 + I + f]) { orig_ff_to_live[f] = (int)live_ffs.size(); live_ffs.push_back(f); sig_slot[1 + I + f] = next_fixed++; }
        }
    }
    cc.num_ff = (int)live_ffs.size();

    if (cc.rf.active) {
        cc.rf.ff_idx_flat.resize(rfd.ff_orig_flat.size());
        for (size_t i = 0; i < rfd.ff_orig_flat.size(); i++) cc.rf.ff_idx_flat[i] = orig_ff_to_live[rfd.ff_orig_flat[i]];
        cc.rf.write_active = rfd.write_active;
        cc.rf.ff_need_unpack.resize(rfd.ff_orig_flat.size(), 0);
        int nu = 0;
        for (size_t i = 0; i < rfd.ff_orig_flat.size(); i++) {
            if (rf_ff_direct_read[rfd.ff_orig_flat[i]]) { cc.rf.ff_need_unpack[i] = 1; nu++; }
        }
        cc.rf.num_unpack_ffs = nu;
        const int ff_slot0_tmp = 2 + cc.num_pi + cc.num_rf_outs;
        const int P_orig = (int)rfd.port_sels.size(); int lp = 0;
        for (int p = 0; p < P_orig; p++) {
            if (!port_live_marked[p]) continue;
            auto& sels = cc.rf.ports[lp++].sels; sels.resize(rfd.D);
            for (int d = 0; d < rfd.D; d++) {
                int sel_orig = rfd.port_sels[p][d];
                if (sel_orig == 0) sels[d] = {0, 0};
                else if (sel_orig == 1) sels[d] = {0, 1};
                else { int slot = sig_slot[get_remap(sel_orig) >> 1]; if (slot >= ff_slot0_tmp) { int ff_id = slot - ff_slot0_tmp; if (rfd.is_rf_ff[live_ffs[ff_id]]) cc.rf.any_sel_is_rf_ff = true; sels[d] = RFSelSource{1, ff_id}; } else { sels[d] = RFSelSource{0, slot}; } }
            }
        }

    }

    std::vector<int> rem_ref(total_simp, 0);
    std::vector<uint8_t> end_pinned(total_simp, 0);
    for (int x : out_lit) { int os = x >> 1; rem_ref[os]++; end_pinned[os] = 1; }
    if (rfd.active && rfd.write_active && rf_live_ffs_marked) {
        for (const auto& wp : rfd.wports) {
            int ws = get_remap(wp.we_sig) >> 1; if (ws > 0) { rem_ref[ws]++; end_pinned[ws] = 1; }
            for (int a : wp.addr_sigs) { int as = get_remap(a) >> 1; if (as > 0) { rem_ref[as]++; end_pinned[as] = 1; } }
            for (int d : wp.data_sigs) { int ds = get_remap(d) >> 1; if (ds > 0) { rem_ref[ds]++; end_pinned[ds] = 1; } }
        }
    }
    for (int m : m_order) {
        const MacroNode& mn = mnodes[m];
        if (mn.s0 > 0) rem_ref[mn.s0]++;
        if (mn.s1 > 0) rem_ref[mn.s1]++;
        if (mn.s2 > 0) rem_ref[mn.s2]++;
    }

    int next_gate_slot = next_fixed;
    constexpr bool min_slot = true;
    std::vector<int> free_slots; if (!min_slot) free_slots.reserve(4096);
    std::vector<uint64_t> fs_l1(1024, 0ULL), fs_l0(16, 0ULL);
    int fs_min_w0 = 16;
    auto push_bs = [&](int slot) {
        int idx = slot - next_fixed;
        size_t w1 = (size_t)idx >> 6, w0 = w1 >> 6;
        if (w0 >= fs_l0.size()) {
            size_t nc0 = std::max(w0 + 16, fs_l0.size() * 2);
            fs_l0.resize(nc0, 0ULL);
            fs_l1.resize(nc0 * 64, 0ULL);
        }
        fs_l1[w1] |= (1ULL << (idx & 63));
        fs_l0[w0] |= (1ULL << (w1 & 63));
        if ((int)w0 < fs_min_w0) fs_min_w0 = (int)w0;
    };
    const int ng = (int)m_order.size();
    cc.gates.reserve(ng); cc.gate_die_mask.reserve(ng);
    std::vector<int> sgate_to_exec(SG, -1);

    auto alloc_slot = [&](int s_id) -> int {
        if (rem_ref[s_id] <= 0) return -1;
        if (min_slot) {
            int n0 = (int)fs_l0.size();
            while (fs_min_w0 < n0 && fs_l0[fs_min_w0] == 0ULL) fs_min_w0++;
            if (fs_min_w0 < n0) {
                int w1 = (fs_min_w0 << 6) + __builtin_ctzll(fs_l0[fs_min_w0]);
                int bit = __builtin_ctzll(fs_l1[w1]);
                fs_l1[w1] &= ~(1ULL << bit);
                if (fs_l1[w1] == 0ULL) fs_l0[fs_min_w0] &= ~(1ULL << (w1 & 63));
                return next_fixed + (w1 << 6) + bit;
            }
            return next_gate_slot++;
        } else {
            if (!free_slots.empty()) { int d = free_slots.back(); free_slots.pop_back(); return d; }
            return next_gate_slot++;
        }
    };

    bool use_tmp_chain = (g_exp_mode & 2048) != 0;
    int prev_tmp_simp = -1;
    for (int idx = 0; idx < ng; idx++) {
        int m = m_order[idx];
        const MacroNode& mn = mnodes[m];
        sgate_to_exec[mn.out0_sg] = idx;
        if (mn.out1_sg >= 0) sgate_to_exec[mn.out1_sg] = idx;
        int s0 = (mn.s0 == prev_tmp_simp) ? -2 : sig_slot[mn.s0];
        int s1 = (mn.s1 > 0) ? ((mn.s1 == prev_tmp_simp) ? -2 : sig_slot[mn.s1]) : -1;
        int s2 = (mn.s2 > 0) ? sig_slot[mn.s2] : -1;

        bool chain_out = false;
        if (use_tmp_chain && mn.op <= OP_ANDN && mn.out1_sg < 0 && idx + 1 < ng) {
            int out_simp = sbase + mn.out0_sg;
            if (rem_ref[out_simp] == 1 && !(sg_meta[mn.out0_sg] & PIN_BIT)) {
                const MacroNode& nmn = mnodes[m_order[idx + 1]];
                if (nmn.op <= OP_ANDN && (nmn.s0 == out_simp || nmn.s1 == out_simp)) {
                    chain_out = true;
                }
            }
        }

        int dst = chain_out ? -2 : alloc_slot(sbase + mn.out0_sg);
        sig_slot[sbase + mn.out0_sg] = dst;
        int dst2 = (mn.out1_sg >= 0) ? alloc_slot(sbase + mn.out1_sg) : -1;
        if (mn.out1_sg >= 0) sig_slot[sbase + mn.out1_sg] = dst2;

        cc.gates.push_back({mn.op, dst, dst2, s0, s1, s2});

        uint8_t die_m = 0;
        if (mn.s0 > 0 && --rem_ref[mn.s0] == 0 && mn.s0 != prev_tmp_simp) { if (!end_pinned[mn.s0]) die_m |= 1; if (mn.s0 >= sbase) (min_slot ? push_bs(s0) : (void)free_slots.push_back(s0)); }
        if (mn.s1 > 0 && --rem_ref[mn.s1] == 0 && mn.s1 != prev_tmp_simp) { if (!end_pinned[mn.s1]) die_m |= 2; if (mn.s1 >= sbase) (min_slot ? push_bs(s1) : (void)free_slots.push_back(s1)); }
        if (mn.s2 > 0 && --rem_ref[mn.s2] == 0) { if (!end_pinned[mn.s2]) die_m |= 4; if (mn.s2 >= sbase) (min_slot ? push_bs(s2) : (void)free_slots.push_back(s2)); }
        cc.gate_die_mask.push_back(die_m);
        prev_tmp_simp = chain_out ? (sbase + mn.out0_sg) : -1;
    }

    cc.num_slots = next_gate_slot;
    cc.num_sig_buf_slots = next_gate_slot - cc.num_ff;
    cc.slot_is_pinned_end.assign(cc.num_slots, 0);

    struct TempGateFF { int exec_idx; int ff_idx; uint8_t inv; uint8_t is_dst2; };
    std::vector<TempGateFF> tmp_gff; tmp_gff.reserve(cc.num_ff);
    for (int ff_id = 0; ff_id < cc.num_ff; ff_id++) {
        int f = live_ffs[ff_id];
        if (cc.rf.write_active && rfd.is_rf_ff[f]) continue;
        int lit = d_lit[f]; int ds = lit >> 1; uint8_t dinv = (uint8_t)(lit & 1);
        if (ds >= sbase) {
            int k = ds - sbase;
            int eidx = sgate_to_exec[k];
            tmp_gff.push_back({eidx, ff_id, dinv, sgate_port[k]});
        } else {
            cc.direct_ffs.push_back({ff_id, sig_slot[ds], dinv});
        }
    }
    std::sort(tmp_gff.begin(), tmp_gff.end(), [](const TempGateFF& a, const TempGateFF& b) {
        if (a.exec_idx != b.exec_idx) return a.exec_idx < b.exec_idx;
        return a.ff_idx < b.ff_idx;
    });
    cc.gate_ff_head.resize(ng + 1);
    cc.gate_ff_target.resize(tmp_gff.size());
    size_t gp_i = 0;
    for (int i = 0; i < ng; i++) {
        cc.gate_ff_head[i] = (int)gp_i;
        while (gp_i < tmp_gff.size() && tmp_gff[gp_i].exec_idx == i) {
            cc.gate_ff_target[gp_i] = {tmp_gff[gp_i].ff_idx, tmp_gff[gp_i].inv, tmp_gff[gp_i].is_dst2};
            gp_i++;
        }
    }
    cc.gate_ff_head[ng] = (int)gp_i;
    std::sort(cc.direct_ffs.begin(), cc.direct_ffs.end(), [](const DirectFF& a, const DirectFF& b) {
        if (a.src_slot != b.src_slot) return a.src_slot < b.src_slot;
        if (a.inv != b.inv) return a.inv < b.inv;
        return a.ff_idx < b.ff_idx;
    });

    const int ff_slot0 = 2 + cc.num_pi + cc.num_rf_outs;
    const int ff_slot1 = ff_slot0 + cc.num_ff;
    cc.out_slot.resize(O); cc.out_inv.resize(O); cc.out_is_ff.resize(O); cc.out_buf_idx.resize(O);
    if (cc.rf.active && cc.rf.write_active) {
        auto mk_src_late = [&](int orig_s, RFSelSource& out_src, uint8_t& out_inv) {
            int lit = get_remap(orig_s);
            out_inv ^= (uint8_t)(lit & 1);
            int s = sig_slot[lit >> 1];
            cc.slot_is_pinned_end[s] = 1;
            if (s >= ff_slot0 && s < ff_slot1) out_src = {1, s - ff_slot0};
            else out_src = {0, (s >= ff_slot1) ? (s - cc.num_ff) : s};
        };
        cc.rf.wports.resize(rfd.wports.size());
        for (size_t p = 0; p < rfd.wports.size(); p++) {
            const auto& wpd = rfd.wports[p];
            auto& wpr = cc.rf.wports[p];
            wpr.we_inv = wpd.we_inv;
            mk_src_late(wpd.we_sig, wpr.we_src, wpr.we_inv);
            for (int d = 0; d < rfd.D; d++) { wpr.addr_inv[d] = 0; mk_src_late(wpd.addr_sigs[d], wpr.addr_src[d], wpr.addr_inv[d]); }
            for (int b = 0; b < rfd.W; b++) { wpr.data_inv[b] = 0; mk_src_late(wpd.data_sigs[b], wpr.data_src[b], wpr.data_inv[b]); }
            bool id_ok = true;
            for (int c_i = 0; c_i < rfd.N; c_i++) { wpr.code_to_row[c_i] = wpd.code_to_row[c_i]; if (wpr.code_to_row[c_i] != c_i) id_ok = false; }
            wpr.identity_map = id_ok;
        }
    }
    for (int j = 0; j < O; j++) {
        int lit = out_lit[j]; int s = sig_slot[lit >> 1];
        cc.out_slot[j] = s; cc.out_inv[j] = (uint8_t)(lit & 1); cc.slot_is_pinned_end[s] = 1;
        if (s >= ff_slot0 && s < ff_slot1) { cc.out_is_ff[j] = 1; cc.out_buf_idx[j] = s - ff_slot0; }
        else { cc.out_is_ff[j] = 0; cc.out_buf_idx[j] = (s >= ff_slot1) ? (s - cc.num_ff) : s; }
    }
        return cc;
}

// =========================================================================
// x86-64 AVX2 JIT Compiler (Windows x64 ABI: RCX = sig, RDX = ff_cur, R8 = ff_next)
// =========================================================================
struct SegmentedJit {
    struct Seg {
        void* mem = nullptr;
        size_t cap = 0;
        size_t code_bytes = 0;
        using Fn = void (*)(__m256i* sig, const __m256i* ff_cur, __m256i* ff_next);
        Fn fn = nullptr;
        ~Seg() { if (mem) VirtualFree(mem, 0, MEM_RELEASE); }
        Seg() = default;
        Seg(const Seg&) = delete;
        Seg& operator=(const Seg&) = delete;
        Seg(Seg&& o) noexcept : mem(o.mem), cap(o.cap), code_bytes(o.code_bytes), fn(o.fn) { o.mem = nullptr; o.fn = nullptr; }
    };

    std::vector<Seg> segs;
    size_t total_bytes = 0;
    int total_loads = 0;
    int total_spills = 0;
    int total_direct_stores = 0;

    bool build(const CompiledCircuit& cc) {
        const int ng = (int)cc.gates.size();
        const int INF = ng + 1000;
        const int ff_slot0 = 2 + cc.num_pi + cc.num_rf_outs;
        const int ff_slot1 = ff_slot0 + cc.num_ff;
        const int n_ff = cc.num_ff;
        const int gate_sig0 = 2 + cc.num_pi + cc.num_rf_outs;

        int comp_threads = std::min(8, std::max(1, omp_get_max_threads()));
        bool use_par_contig = (g_exp_mode & 64) != 0 && ng >= 8192 && comp_threads > 1;
        int n_segs = use_par_contig ? comp_threads : 1;
        int seg_size = (ng == 0) ? 1 : (ng + n_segs - 1) / n_segs;
        if (n_segs > 1) n_segs = (ng + seg_size - 1) / seg_size;

        // Compute exact out_next[si][s] across segment boundaries in parallel!
        std::vector<std::vector<int>> seg_out_next(n_segs);
        if (n_segs > 1) {
            std::vector<std::vector<int>> f_read(n_segs, std::vector<int>(cc.num_slots, INF));
            std::vector<std::vector<int>> f_write(n_segs, std::vector<int>(cc.num_slots, INF));
            #pragma omp parallel for schedule(static) num_threads(n_segs)
            for (int si = 0; si < n_segs; si++) {
                int g_beg = si * seg_size; while (g_beg > 0 && g_beg < ng && cc.gates[g_beg - 1].dst == -2) g_beg++;
                int g_end = std::min(ng, (si + 1) * seg_size); while (g_end > 0 && g_end < ng && cc.gates[g_end - 1].dst == -2) g_end++;
                int* fr = f_read[si].data();
                int* fw = f_write[si].data();
                for (int i = g_beg; i < g_end; i++) {
                    const ExecGate& eg = cc.gates[i];
                    if (eg.s0 >= 0 && fw[eg.s0] == INF && fr[eg.s0] == INF) fr[eg.s0] = i;
                    if (eg.s1 >= 0 && fw[eg.s1] == INF && fr[eg.s1] == INF) fr[eg.s1] = i;
                    if (eg.s2 >= 0 && fw[eg.s2] == INF && fr[eg.s2] == INF) fr[eg.s2] = i;
                    if (eg.dst >= 0 && fw[eg.dst] == INF) fw[eg.dst] = i;
                    if (eg.dst2 >= 0 && fw[eg.dst2] == INF) fw[eg.dst2] = i;
                }
            }
            for (int si = 0; si < n_segs; si++) seg_out_next[si].resize(cc.num_slots, INF);
            #pragma omp parallel for schedule(static) num_threads(n_segs)
            for (int s = 0; s < cc.num_slots; s++) {
                int nxt = cc.slot_is_pinned_end[s] ? ng : INF;
                for (int si = n_segs - 1; si >= 0; si--) {
                    seg_out_next[si][s] = nxt;
                    int r = f_read[si][s], w = f_write[si][s];
                    if (r < INF) nxt = r;
                    else if (w < INF) nxt = INF;
                }
            }
        } else {
            seg_out_next[0].resize(cc.num_slots);
            for (int s = 0; s < cc.num_slots; s++) seg_out_next[0][s] = cc.slot_is_pinned_end[s] ? ng : INF;
        }

        std::vector<std::unique_ptr<uint8_t[]>> seg_bufs(n_segs);
        std::vector<size_t> seg_b(n_segs, 0);
        std::vector<int> seg_ld(n_segs, 0), seg_sp(n_segs, 0), seg_ds(n_segs, 0);

        #pragma omp parallel for schedule(static) num_threads(n_segs) if(n_segs > 1)
        for (int si = 0; si < n_segs; si++) {
            int g_beg = (ng == 0) ? 0 : si * seg_size; if (ng > 0) while (g_beg > 0 && g_beg < ng && cc.gates[g_beg - 1].dst == -2) g_beg++;
            int g_end = (ng == 0) ? 0 : std::min(ng, (si + 1) * seg_size); if (ng > 0) while (g_end > 0 && g_end < ng && cc.gates[g_end - 1].dst == -2) g_end++;
            int loc_n = g_end - g_beg;

            std::vector<int> op0_next(loc_n, INF), op1_next(loc_n, INF), op2_next(loc_n, INF), dst_next(loc_n, INF), dst2_next(loc_n, INF);
            {
                std::vector<int> last_seen = seg_out_next[si];
                for (int i = g_end - 1; i >= g_beg; i--) {
                    int li = i - g_beg;
                    const ExecGate& eg = cc.gates[i];
                    if (eg.s0 >= 0) op0_next[li] = last_seen[eg.s0];
                    if (eg.s1 >= 0) op1_next[li] = last_seen[eg.s1];
                    if (eg.s2 >= 0) op2_next[li] = last_seen[eg.s2];
                    if (eg.s0 >= 0) last_seen[eg.s0] = i;
                    if (eg.s1 >= 0) last_seen[eg.s1] = i;
                    if (eg.s2 >= 0) last_seen[eg.s2] = i;
                    if (eg.dst >= 0) { dst_next[li] = last_seen[eg.dst]; last_seen[eg.dst] = INF; }
                    if (eg.dst2 >= 0) { dst2_next[li] = last_seen[eg.dst2]; last_seen[eg.dst2] = INF; }
                }
            }

            size_t seg_ff_cnt = (size_t)(cc.gate_ff_head[g_end] - cc.gate_ff_head[g_beg]);
            size_t bcap = (size_t)loc_n * 64 + seg_ff_cnt * 16 + (si == 0 ? cc.direct_ffs.size() * 16 : 0) + 4096;
            seg_bufs[si].reset(new uint8_t[bcap]);
            uint8_t* buf_base = seg_bufs[si].get();
            uint8_t* p = buf_base;

            auto emit_u8 = [&](uint8_t b) { *p++ = b; };
            auto emit_u32 = [&](uint32_t v) { memcpy(p, &v, 4); p += 4; };

            bool use_c5 = (g_exp_mode & 2) != 0;
            bool use_disp8_ptrs = (g_exp_mode & 4) != 0;
            constexpr bool opt_fm2 = false;
            constexpr bool opt_fm1 = true;
            bool use_cold_bypass = ((g_exp_mode & 2) != 0) && !(g_exp_mode & 1024);

            auto vex_rr = [&](uint8_t opcode, int reg, int vvvv, int rm) {
                if (use_c5 && rm < 8) {
                    uint8_t b1 = ((reg < 8) ? 0x80 : 0) | (((~vvvv) & 0xF) << 3) | 0x05;
                    p[0] = 0xC5; p[1] = b1; p[2] = opcode;
                    p[3] = (uint8_t)(0xC0 | ((reg & 7) << 3) | (rm & 7));
                    p += 4;
                } else {
                    uint8_t b1 = 0x01 | ((reg < 8) ? 0x80 : 0) | 0x40 | ((rm < 8) ? 0x20 : 0);
                    uint8_t b2 = 0x05 | ((uint8_t)((~vvvv) & 0xF) << 3);
                    p[0] = 0xC4; p[1] = b1; p[2] = b2; p[3] = opcode;
                    p[4] = (uint8_t)(0xC0 | ((reg & 7) << 3) | (rm & 7));
                    p += 5;
                }
            };

            auto vex_rm_base = [&](uint8_t opcode, int reg, int vvvv, int base_reg, int32_t disp) {
                if (use_c5 && base_reg < 8) {
                    uint8_t b1 = ((reg < 8) ? 0x80 : 0) | (((~vvvv) & 0xF) << 3) | 0x05;
                    p[0] = 0xC5; p[1] = b1; p[2] = opcode; p += 3;
                } else {
                    uint8_t b1 = 0x01 | ((reg < 8) ? 0x80 : 0) | 0x40 | ((base_reg < 8) ? 0x20 : 0);
                    uint8_t b2 = 0x05 | ((uint8_t)((~vvvv) & 0xF) << 3);
                    p[0] = 0xC4; p[1] = b1; p[2] = b2; p[3] = opcode; p += 4;
                }
                uint8_t rm = (uint8_t)(base_reg & 7);
                if (disp == 0 && rm != 5) {
                    *p++ = (uint8_t)(((reg & 7) << 3) | rm);
                } else if (disp >= -128 && disp <= 127) {
                    *p++ = (uint8_t)(0x40 | ((reg & 7) << 3) | rm);
                    *p++ = (uint8_t)(int8_t)disp;
                } else {
                    *p++ = (uint8_t)(0x80 | ((reg & 7) << 3) | rm);
                    emit_u32((uint32_t)disp);
                }
            };

            auto vex_rm_slot = [&](uint8_t opcode, int reg, int vvvv, int slot) {
                if (slot >= ff_slot0 && slot < ff_slot1) {
                    vex_rm_base(opcode, reg, vvvv, 2 /* RDX */, (slot - ff_slot0) * 32);
                } else {
                    int sig_idx = (slot >= ff_slot1) ? (slot - n_ff) : slot;
                    if (use_disp8_ptrs && sig_idx >= gate_sig0 && sig_idx < gate_sig0 + 24) {
                        int d = sig_idx - gate_sig0;
                        if (d < 8) vex_rm_base(opcode, reg, vvvv, 6 /* RSI */, (d - 4) * 32);
                        else if (d < 16) vex_rm_base(opcode, reg, vvvv, 3 /* RBX */, (d - 12) * 32);
                        else vex_rm_base(opcode, reg, vvvv, 5 /* RBP */, (d - 20) * 32);
                    } else {
                        vex_rm_base(opcode, reg, vvvv, 1 /* RCX */, sig_idx * 32);
                    }
                }
            };

            int ff_next_reg = use_c5 ? 7 /* RDI */ : 8 /* R8 */;

            auto save_xmm_rsp = [&](int xmm_r, int disp) {
                uint8_t b1 = 0x01 | ((xmm_r < 8) ? 0x80 : 0) | 0x40 | 0x20;
                uint8_t b2 = 0x01 | (0xF << 3);
                p[0] = 0xC4; p[1] = b1; p[2] = b2; p[3] = 0x7F; p += 4;
                if (disp == 0) { *p++ = (uint8_t)(0x04 | ((xmm_r & 7) << 3)); *p++ = 0x24; }
                else if (disp <= 127) { *p++ = (uint8_t)(0x44 | ((xmm_r & 7) << 3)); *p++ = 0x24; *p++ = (uint8_t)disp; }
                else { *p++ = (uint8_t)(0x84 | ((xmm_r & 7) << 3)); *p++ = 0x24; emit_u32((uint32_t)disp); }
            };
            auto load_xmm_rsp = [&](int xmm_r, int disp) {
                uint8_t b1 = 0x01 | ((xmm_r < 8) ? 0x80 : 0) | 0x40 | 0x20;
                uint8_t b2 = 0x01 | (0xF << 3);
                p[0] = 0xC4; p[1] = b1; p[2] = b2; p[3] = 0x6F; p += 4;
                if (disp == 0) { *p++ = (uint8_t)(0x04 | ((xmm_r & 7) << 3)); *p++ = 0x24; }
                else if (disp <= 127) { *p++ = (uint8_t)(0x44 | ((xmm_r & 7) << 3)); *p++ = 0x24; *p++ = (uint8_t)disp; }
                else { *p++ = (uint8_t)(0x84 | ((xmm_r & 7) << 3)); *p++ = 0x24; emit_u32((uint32_t)disp); }
            };

            if (si == 0) {
                if (use_disp8_ptrs) {
                    emit_u8(0x53); emit_u8(0x55); emit_u8(0x56); emit_u8(0x57);
                    emit_u8(0x48); emit_u8(0x81); emit_u8(0xEC); emit_u32(168);
                    for (int r = 6; r <= 15; r++) save_xmm_rsp(r, (r - 6) * 16);
                    p[0]=0x4C; p[1]=0x89; p[2]=0xC7; p+=3;
                    p[0]=0x48; p[1]=0x8D; p[2]=0xB1; p+=3; emit_u32((uint32_t)((gate_sig0 + 4) * 32));
                    p[0]=0x48; p[1]=0x8D; p[2]=0x99; p+=3; emit_u32((uint32_t)((gate_sig0 + 12) * 32));
                    p[0]=0x48; p[1]=0x8D; p[2]=0xA9; p+=3; emit_u32((uint32_t)((gate_sig0 + 20) * 32));
                } else if (use_c5) {
                    emit_u8(0x57);
                    emit_u8(0x48); emit_u8(0x81); emit_u8(0xEC); emit_u32(160);
                    for (int r = 6; r <= 15; r++) save_xmm_rsp(r, (r - 6) * 16);
                    p[0]=0x4C; p[1]=0x89; p[2]=0xC7; p+=3;
                } else {
                    emit_u8(0x48); emit_u8(0x81); emit_u8(0xEC); emit_u32(168);
                    for (int r = 6; r <= 15; r++) save_xmm_rsp(r, (r - 6) * 16);
                }

                if (!cc.direct_ffs.empty()) {
                    size_t di = 0, dn = cc.direct_ffs.size();
                    while (di < dn) {
                        int s = cc.direct_ffs[di].src_slot;
                        size_t dj = di;
                        while (dj < dn && cc.direct_ffs[dj].src_slot == s) dj++;
                        if (s == 0) {
                            bool loaded0 = false, loaded1 = false;
                            for (size_t k = di; k < dj; k++) {
                                if (!cc.direct_ffs[k].inv) {
                                    if (!loaded0) { vex_rm_base(0x6F, 14, 0, 1, 0); loaded0 = true; }
                                    vex_rm_base(0x7F, 14, 0, ff_next_reg, cc.direct_ffs[k].ff_idx * 32);
                                } else {
                                    if (!loaded1) { vex_rm_base(0x6F, 15, 0, 1, 32); loaded1 = true; }
                                    vex_rm_base(0x7F, 15, 0, ff_next_reg, cc.direct_ffs[k].ff_idx * 32);
                                }
                            }
                        } else {
                            vex_rm_slot(0x6F, 14, 0, s);
                            bool inv_done = false;
                            for (size_t k = di; k < dj; k++) {
                                if (!cc.direct_ffs[k].inv) {
                                    vex_rm_base(0x7F, 14, 0, ff_next_reg, cc.direct_ffs[k].ff_idx * 32);
                                } else {
                                    if (!inv_done) { vex_rm_base(0xEF, 15, 14, 1, 32); inv_done = true; }
                                    vex_rm_base(0x7F, 15, 0, ff_next_reg, cc.direct_ffs[k].ff_idx * 32);
                                }
                            }
                        }
                        di = dj;
                    }
                }
            }

            constexpr int NUM_CACHE = 15;
            constexpr int TMP_REG = 15;
            int reg_slot[NUM_CACHE];
            bool reg_dirty[NUM_CACHE];
            int reg_next_use[NUM_CACHE];
            for (int r = 0; r < NUM_CACHE; r++) { reg_slot[r] = -1; reg_dirty[r] = false; reg_next_use[r] = INF; }
            std::vector<int8_t> slot_reg(cc.num_slots, -1);

            int l_loads = 0, l_spills = 0, l_ds = 0;

            auto alloc_reg = [&](int pin0, int pin1, int pin2, int p0, int p1, int p2, int wanted_next) -> int {
                constexpr bool d_cold = false;
                if (d_cold && use_cold_bypass && wanted_next >= 0 && wanted_next < INF) {
                    int max_nu = -1;
                    for (int r = 0; r < NUM_CACHE; r++) {
                        if (reg_slot[r] < 0) { max_nu = INF; break; }
                        if (r == pin0 || r == pin1 || r == pin2) continue;
                        if (reg_next_use[r] > max_nu) max_nu = reg_next_use[r];
                    }
                    if (max_nu < INF && wanted_next > max_nu) return -1;
                }
                if (p0 >= 0) return p0;
                if (p1 >= 0) return p1;
                if (p2 >= 0) return p2;
                for (int r = 0; r < NUM_CACHE; r++) if (r != pin0 && r != pin1 && r != pin2 && reg_slot[r] < 0) return r;
                int best = -1, best_next = -1;
                bool best_clean = false;
                for (int r = 0; r < NUM_CACHE; r++) {
                    if (r == pin0 || r == pin1 || r == pin2) continue;
                    int nu = reg_next_use[r];
                    bool is_clean = !reg_dirty[r];
                    if (nu > best_next || (nu == best_next && is_clean && !best_clean)) {
                        best_next = nu; best_clean = is_clean; best = r;
                    }
                }
                if (use_cold_bypass && wanted_next >= 0 && wanted_next > best_next && wanted_next < INF) {
                    return -1;
                }
                int old_s = reg_slot[best];
                if (old_s >= 0) {
                    if (reg_dirty[best]) {
                        l_spills++;
                        vex_rm_slot(0x7F, best, 0, old_s);
                        reg_dirty[best] = false;
                    }
                    slot_reg[old_s] = -1;
                    reg_slot[best] = -1;
                    reg_next_use[best] = INF;
                }
                return best;
            };

            auto ensure_in_reg = [&](int s, int pin0, int pin1, int cur_i) -> int {
                int r = slot_reg[s];
                if (r >= 0) { reg_next_use[r] = cur_i; return r; }
                r = alloc_reg(pin0, pin1, -1, -1, -1, -1, -1);
                l_loads++;
                vex_rm_slot(0x6F, r, 0, s);
                reg_slot[r] = s; reg_dirty[r] = false; reg_next_use[r] = cur_i; slot_reg[s] = (int8_t)r;
                return r;
            };

            for (int i = g_beg; i < g_end; i++) {
                int li = i - g_beg;
                const ExecGate& eg = cc.gates[i];
                uint8_t dm = cc.gate_die_mask[i];
                bool d0 = (dm & 1) != 0, d1 = (dm & 2) != 0, d2 = (dm & 4) != 0;
                int s0 = eg.s0, s1 = eg.s1, s2 = eg.s2;
                int n0 = op0_next[li], n1 = op1_next[li], n2 = op2_next[li];
                int r0 = (s0 == -2) ? TMP_REG : slot_reg[s0];
                int r1 = (s1 == -2) ? TMP_REG : ((s1 >= 0) ? slot_reg[s1] : -1);
                int r2 = (s2 >= 0) ? slot_reg[s2] : -1;
                int r_dst = -1, r_dst2 = -1;
                bool direct_store = false;
                int wnext = (eg.dst >= 0) ? dst_next[li] : -1;

                if (eg.op <= OP_XOR) {
                    uint8_t opcode = (eg.op == OP_AND) ? 0xDB : (eg.op == OP_OR ? 0xEB : 0xEF);
                    if (r0 < 0 && r1 >= 0 && opt_fm1) { std::swap(s0, s1); std::swap(r0, r1); std::swap(d0, d1); std::swap(n0, n1); }
                    if (eg.dst == -2) {
                        r_dst = TMP_REG;
                        if (r0 < 0) {
                            l_loads++;
                            vex_rm_slot(0x6F, TMP_REG, 0, s0);
                            vex_rm_slot(opcode, TMP_REG, TMP_REG, s1);
                        } else if (r1 >= 0) {
                            int va = r0, vb = r1;
                            if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                            vex_rr(opcode, TMP_REG, va, vb);
                        } else {
                            vex_rm_slot(opcode, TMP_REG, r0, s1);
                        }
                    } else if (r0 < 0) {
                        r_dst = alloc_reg(-1, -1, -1, -1, -1, -1, wnext);
                        if (r_dst < 0) { r_dst = TMP_REG; direct_store = true; }
                        l_loads++;
                        vex_rm_slot(0x6F, r_dst, 0, s0);
                        vex_rm_slot(opcode, r_dst, r_dst, s1);
                    } else {
                        int pin0 = (r0 != TMP_REG) ? r0 : -1;
                        int pin1 = (r1 >= 0 && r1 != TMP_REG) ? r1 : -1;
                        r_dst = alloc_reg(pin0, pin1, -1, (d0 && pin0 >= 0) ? pin0 : -1, (d1 && pin1 >= 0) ? pin1 : -1, -1, wnext);
                        if (r_dst < 0) { r_dst = TMP_REG; direct_store = true; }
                        if (r1 >= 0) {
                            int va = r0, vb = r1;
                            if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                            vex_rr(opcode, r_dst, va, vb);
                        } else {
                            vex_rm_slot(opcode, r_dst, r0, s1);
                        }
                    }
                } else if (eg.op == OP_ANDN) {
                    constexpr bool opt_andn_tmp = true;
                    if (r0 < 0) {
                        bool use_tmp0 = (eg.dst == -2 && r1 != TMP_REG);
                        if (!use_tmp0 && opt_andn_tmp && r1 != TMP_REG) {
                            if (d0) use_tmp0 = true;
                            else {
                                int max_nu = -1;
                                for (int r = 0; r < NUM_CACHE; r++) {
                                    if (reg_slot[r] < 0) { max_nu = INF; break; }
                                    if (r != r1 && reg_next_use[r] > max_nu) max_nu = reg_next_use[r];
                                }
                                if (n0 > max_nu) use_tmp0 = true;
                            }
                        }
                        if (use_tmp0) {
                            l_loads++;
                            vex_rm_slot(0x6F, TMP_REG, 0, s0);
                            r0 = TMP_REG;
                        } else {
                            r0 = ensure_in_reg(s0, (r1 >= 0 && r1 != TMP_REG) ? r1 : -1, -1, i);
                        }
                    }
                    r1 = (s1 == -2) ? TMP_REG : slot_reg[s1];
                    if (eg.dst == -2) {
                        r_dst = TMP_REG;
                    } else {
                        int pin0 = (r0 != TMP_REG) ? r0 : -1;
                        int pin1 = (r1 >= 0 && r1 != TMP_REG) ? r1 : -1;
                        r_dst = alloc_reg(pin0, pin1, -1, (d0 && pin0 >= 0) ? pin0 : -1, (d1 && pin1 >= 0) ? pin1 : -1, -1, wnext);
                        if (r_dst < 0) { r_dst = TMP_REG; direct_store = true; }
                    }
                    if (r1 >= 0) vex_rr(0xDF, r_dst, r0, r1);
                    else vex_rm_slot(0xDF, r_dst, r0, s1);
                } else if (eg.op == OP_MUX_NN) {
                    if (r0 < 0 && r1 >= 0 && opt_fm1) {
                        // s1 is in reg -> s1 ^ ((s1 ^ s2) & s0) without loading s0 into cache!
                        if (r2 >= 0) { int va = r1, vb = r2; if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb); vex_rr(0xEF, TMP_REG, va, vb); }
                        else vex_rm_slot(0xEF, TMP_REG, r1, s2);
                        vex_rm_slot(0xDB, TMP_REG, TMP_REG, s0);
                        r_dst = alloc_reg(r1, -1, -1, d1 ? r1 : -1, -1, -1, wnext);
                        if (r_dst < 0) { r_dst = TMP_REG; direct_store = true; }
                        int va = r1, vb = TMP_REG;
                        if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                        vex_rr(0xEF, r_dst, va, vb);
                    } else if (r0 < 0 && opt_fm2) {
                        // r0 < 0 && r1 < 0: load s1 ONCE into r_dst (1 alloc instead of 2!), compute s1 ^ ((s1 ^ s2) & s0)!
                        r_dst = alloc_reg(r2, -1, -1, -1, -1, -1, -1);
                        l_loads++;
                        vex_rm_slot(0x6F, r_dst, 0, s1);
                        if (r2 >= 0) { int va = r_dst, vb = r2; if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb); vex_rr(0xEF, TMP_REG, va, vb); }
                        else vex_rm_slot(0xEF, TMP_REG, r_dst, s2);
                        vex_rm_slot(0xDB, TMP_REG, TMP_REG, s0);
                        vex_rr(0xEF, r_dst, r_dst, TMP_REG);
                    } else {
                        if (r0 < 0) r0 = ensure_in_reg(s0, r1, r2, i);
                        r1 = slot_reg[s1]; r2 = slot_reg[s2];
                        constexpr bool opt_muxnn_cold = true;
                        if (opt_muxnn_cold && r1 >= 0 && !d0 && !d1 && !(r2 >= 0 && d2)) {
                            if (r2 >= 0) { int va = r1, vb = r2; if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb); vex_rr(0xEF, TMP_REG, va, vb); }
                            else vex_rm_slot(0xEF, TMP_REG, r1, s2);
                            int va = TMP_REG, vb = r0; if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                            vex_rr(0xDB, TMP_REG, va, vb);
                            r_dst = alloc_reg(r0, r1, r2, -1, -1, -1, wnext);
                            if (r_dst < 0) { r_dst = TMP_REG; direct_store = true; }
                            vex_rr(0xEF, r_dst, r1, TMP_REG);
                        } else {
                            r_dst = alloc_reg(r0, r1, r2, d0 ? r0 : -1, (r1 >= 0 && d1) ? r1 : -1, (r2 >= 0 && d2) ? r2 : -1, -1);
                            if (r2 >= 0) vex_rr(0xDB, TMP_REG, r0, r2);
                            else vex_rm_slot(0xDB, TMP_REG, r0, s2);
                            if (r1 >= 0) vex_rr(0xDF, r_dst, r0, r1);
                            else vex_rm_slot(0xDF, r_dst, r0, s1);
                            vex_rr(0xEB, r_dst, r_dst, TMP_REG);
                        }
                    }
                } else if (eg.op == OP_MUX_NI) {
                    constexpr bool opt_muxni_tmp = true;
                    if (r0 < 0) r0 = ensure_in_reg(s0, r1, r2, i);
                    r2 = slot_reg[s2];
                    if (r2 < 0 && opt_muxni_tmp) {
                        r1 = slot_reg[s1];
                        l_loads++;
                        vex_rm_slot(0x6F, TMP_REG, 0, s2);
                        vex_rr(0xDF, TMP_REG, TMP_REG, r0);
                        r_dst = alloc_reg(r0, r1, -1, d0 ? r0 : -1, (r1 >= 0 && d1) ? r1 : -1, -1, -1);
                        if (r1 >= 0) vex_rr(0xDF, r_dst, r0, r1);
                        else vex_rm_slot(0xDF, r_dst, r0, s1);
                        vex_rr(0xEB, r_dst, r_dst, TMP_REG);
                    } else {
                        if (r2 < 0) r2 = ensure_in_reg(s2, r0, slot_reg[s1], i);
                        r0 = slot_reg[s0]; r1 = slot_reg[s1];
                        r_dst = alloc_reg(r0, r1, r2, d0 ? r0 : -1, (r1 >= 0 && d1) ? r1 : -1, d2 ? r2 : -1, -1);
                        vex_rr(0xDF, TMP_REG, r2, r0);
                        if (r1 >= 0) vex_rr(0xDF, r_dst, r0, r1);
                        else vex_rm_slot(0xDF, r_dst, r0, s1);
                        vex_rr(0xEB, r_dst, r_dst, TMP_REG);
                    }
                } else if (eg.op == OP_HA) {
                    constexpr bool ha_cold = true;
                    if (r0 < 0 && r1 >= 0 && opt_fm1) { std::swap(s0, s1); std::swap(r0, r1); std::swap(d0, d1); std::swap(n0, n1); }
                    if (r0 < 0) r0 = ensure_in_reg(s0, r1, -1, i);
                    r1 = slot_reg[s1];
                    bool no_ff_here = (cc.gate_ff_head[i] == cc.gate_ff_head[i + 1]);
                    int w2next = (ha_cold && no_ff_here && eg.dst2 >= 0) ? dst2_next[li] : -1;
                    r_dst2 = alloc_reg(r0, r1, -1, -1, -1, -1, w2next);
                    if (r_dst2 < 0) {
                        if (r1 >= 0) vex_rr(0xDB, TMP_REG, r0, r1);
                        else vex_rm_slot(0xDB, TMP_REG, r0, s1);
                        l_ds++;
                        vex_rm_slot(0x7F, TMP_REG, 0, eg.dst2);
                    } else {
                        if (r1 >= 0) vex_rr(0xDB, r_dst2, r0, r1);
                        else vex_rm_slot(0xDB, r_dst2, r0, s1);
                    }
                    int w1next = (ha_cold && no_ff_here && eg.dst >= 0) ? wnext : -1;
                    // If !d0 && !d1, allow cold_bypass; also if wnext > max_nu when d0? Wait: alloc_reg handles !p0 && !p1 first!
                    r_dst = alloc_reg(r0, r1, r_dst2, d0 ? r0 : -1, (r1 >= 0 && d1) ? r1 : -1, -1, w1next);
                    if (r_dst < 0) { r_dst = TMP_REG; direct_store = true; }
                    if (r1 >= 0) {
                        int va = r0, vb = r1;
                        if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                        vex_rr(0xEF, r_dst, va, vb);
                    } else vex_rm_slot(0xEF, r_dst, r0, s1);
                } else if (eg.op == OP_FA) {
                    if (r0 < 0 && r1 >= 0 && opt_fm1) { std::swap(s0, s1); std::swap(r0, r1); std::swap(d0, d1); std::swap(n0, n1); }
                    if (r0 < 0) r0 = ensure_in_reg(s0, r1, r2, i);
                    r1 = slot_reg[s1]; r2 = slot_reg[s2];
                    if (r1 >= 0) {
                        int va = r0, vb = r1;
                        if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                        vex_rr(0xEF, TMP_REG, va, vb);
                    } else vex_rm_slot(0xEF, TMP_REG, r0, s1);
                    r_dst2 = alloc_reg(r0, r1, r2, (d0 && r0 != r2) ? r0 : -1, (r1 >= 0 && d1 && r1 != r2) ? r1 : -1, -1, -1);
                    if (r1 >= 0) {
                        int va = r0, vb = r1;
                        if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                        vex_rr(0xDB, r_dst2, va, vb);
                    } else vex_rm_slot(0xDB, r_dst2, r0, s1);
                    int pref_d0 = (d0 && r0 != r_dst2 && r0 != r2) ? r0 : -1;
                    int pref_d1 = (r1 >= 0 && d1 && r1 != r_dst2 && r1 != r2) ? r1 : -1;
                    if (r2 < 0 || d2) {
                        int pref_d2 = (r2 >= 0 && d2 && r2 != r_dst2) ? r2 : -1;
                        r_dst = alloc_reg(r_dst2, r2, -1, pref_d0, pref_d1, pref_d2, -1);
                        if (r2 >= 0) {
                            int va = TMP_REG, vb = r2;
                            if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                            vex_rr(0xEF, r_dst, va, vb);
                        } else {
                            vex_rm_slot(0xEF, r_dst, TMP_REG, s2);
                        }
                        vex_rr(0xDF, TMP_REG, r_dst, TMP_REG);
                        vex_rr(0xEB, r_dst2, r_dst2, TMP_REG);
                    } else {
                        r_dst = alloc_reg(r_dst2, r2, -1, pref_d0, pref_d1, -1, -1);
                        if (r2 >= 0) {
                            int va = TMP_REG, vb = r2;
                            if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                            vex_rr(0xEF, r_dst, va, vb);
                        } else vex_rm_slot(0xEF, r_dst, TMP_REG, s2);
                        if (r2 >= 0) {
                            int va = TMP_REG, vb = r2;
                            if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                            vex_rr(0xDB, TMP_REG, va, vb);
                        } else vex_rm_slot(0xDB, TMP_REG, TMP_REG, s2);
                        vex_rr(0xEB, r_dst2, r_dst2, TMP_REG);
                    }
                } else if (eg.op >= OP_3_BASE) {
                    int code = eg.op - OP_3_BASE;
                    int opA = code / 5; // 0:AND, 1:OR, 2:XOR, 3:ANDN
                    int opB = code % 5; // 0:AND, 1:OR, 2:XOR, 3:ANDN_TN((~t)&s2), 4:ANDN_NT((~s2)&t)
                    // Step 1: TMP_REG = opA(s0, s1) WITHOUT evicting cache registers!
                    if (opA == OP_ANDN) {
                        if (r0 >= 0) {
                            if (r1 >= 0) vex_rr(0xDF, TMP_REG, r0, r1);
                            else vex_rm_slot(0xDF, TMP_REG, r0, s1);
                        } else {
                            l_loads++;
                            vex_rm_slot(0x6F, TMP_REG, 0, s0);
                            if (r1 >= 0) vex_rr(0xDF, TMP_REG, TMP_REG, r1);
                            else vex_rm_slot(0xDF, TMP_REG, TMP_REG, s1);
                        }
                    } else {
                        uint8_t opcA = (opA == OP_AND) ? 0xDB : (opA == OP_OR ? 0xEB : 0xEF);
                        if (r0 < 0 && r1 >= 0 && opt_fm1) {
                            int va = r1;
                            vex_rm_slot(opcA, TMP_REG, va, s0);
                        } else if (r0 >= 0 && r1 >= 0) {
                            int va = r0, vb = r1;
                            if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                            vex_rr(opcA, TMP_REG, va, vb);
                        } else if (r0 >= 0) {
                            vex_rm_slot(opcA, TMP_REG, r0, s1);
                        } else {
                            l_loads++;
                            vex_rm_slot(0x6F, TMP_REG, 0, s0);
                            vex_rm_slot(opcA, TMP_REG, TMP_REG, s1);
                        }
                    }
                    // Free dying s0/s1 BEFORE allocating r_dst / loading s2 so we never spill dead s0/s1 and reuse their regs immediately!
                    auto kill_early = [&](int s, bool dies) {
                        if (!dies) return;
                        int r = slot_reg[s];
                        if (r >= 0) { reg_slot[r] = -1; reg_dirty[r] = false; reg_next_use[r] = INF; slot_reg[s] = -1; }
                    };
                    kill_early(s0, d0); kill_early(s1, d1);
                    d0 = false; d1 = false; // Already killed cleanly!
                    r2 = slot_reg[s2]; // Re-read in case (didn't change unless killed -> impossible since d0=0 when s0==s2!)
                    if (opB == 4) { // (~s2) & TMP_REG -> need s2 in reg!
                        if (r2 < 0) r2 = ensure_in_reg(s2, -1, -1, i);
                        r_dst = alloc_reg(r2, -1, -1, d2 ? r2 : -1, -1, -1, wnext);
                        if (r_dst < 0) { r_dst = TMP_REG; direct_store = true; }
                        vex_rr(0xDF, r_dst, r2, TMP_REG);
                    } else {
                        uint8_t opcB = (opB == 0) ? 0xDB : (opB == 1 ? 0xEB : (opB == 2 ? 0xEF : 0xDF));
                        r_dst = alloc_reg(r2, -1, -1, (r2 >= 0 && d2) ? r2 : -1, -1, -1, wnext);
                        if (r_dst < 0) { r_dst = TMP_REG; direct_store = true; }
                        if (r2 >= 0) {
                            if (opB == 3) vex_rr(0xDF, r_dst, TMP_REG, r2);
                            else {
                                int va = TMP_REG, vb = r2;
                                if (use_c5 && vb >= 8 && va < 8) std::swap(va, vb);
                                vex_rr(opcB, r_dst, va, vb);
                            }
                        } else {
                            vex_rm_slot(opcB, r_dst, TMP_REG, s2);
                        }
                    }
                }


                int f0 = cc.gate_ff_head[i], f1 = cc.gate_ff_head[i + 1];
                if (f0 < f1) {
                    for (int pass = 0; pass < 2; pass++) {
                        int cur_reg = (pass == 0) ? r_dst : r_dst2;
                        if (cur_reg < 0) continue;
                        bool any_p = false;
                        for (int ptr = f0; ptr < f1; ptr++) if (cc.gate_ff_target[ptr].is_dst2 == pass) any_p = true;
                        if (!any_p) continue;
                        bool inv_ready = false;
                        for (int ptr = f0; ptr < f1; ptr++) {
                            if (cc.gate_ff_target[ptr].is_dst2 == pass && !cc.gate_ff_target[ptr].inv) {
                                vex_rm_base(0x7F, cur_reg, 0, ff_next_reg, cc.gate_ff_target[ptr].ff_idx * 32);
                            }
                        }
                        for (int ptr = f0; ptr < f1; ptr++) {
                            if (cc.gate_ff_target[ptr].is_dst2 == pass && cc.gate_ff_target[ptr].inv) {
                                if (!inv_ready) {
                                    if (cur_reg == TMP_REG) {
                                        if (direct_store && eg.dst >= 0) {
                                            l_ds++; vex_rm_slot(0x7F, TMP_REG, 0, eg.dst); direct_store = false;
                                        }
                                        vex_rm_base(0xEF, TMP_REG, TMP_REG, 1, 32);
                                    } else {
                                        vex_rm_base(0xEF, TMP_REG, cur_reg, 1, 32);
                                    }
                                    inv_ready = true;
                                }
                                vex_rm_base(0x7F, TMP_REG, 0, ff_next_reg, cc.gate_ff_target[ptr].ff_idx * 32);
                            }
                        }
                    }
                }

                int keep_dst = (eg.dst >= 0 && !direct_store) ? r_dst : -1;
                int keep_dst2 = (eg.dst2 >= 0) ? r_dst2 : -1;
                auto kill2 = [&](int s, bool dies) {
                    if (!dies || s < 0) return;
                    int r = slot_reg[s];
                    if (r >= 0) {
                        if (r != keep_dst && r != keep_dst2) { reg_slot[r] = -1; reg_dirty[r] = false; reg_next_use[r] = INF; }
                        slot_reg[s] = -1;
                    }
                };
                kill2(s0, d0); kill2(s1, d1); kill2(s2, d2);

                if (s0 >= 0 && !d0 && slot_reg[s0] >= 0) reg_next_use[slot_reg[s0]] = n0;
                if (s1 >= 0 && !d1 && slot_reg[s1] >= 0) reg_next_use[slot_reg[s1]] = n1;
                if (s2 >= 0 && !d2 && slot_reg[s2] >= 0) reg_next_use[slot_reg[s2]] = n2;

                if (eg.dst >= 0) {
                    if (direct_store) {
                        l_ds++; vex_rm_slot(0x7F, TMP_REG, 0, eg.dst);
                    } else if (r_dst != TMP_REG) {
                        reg_slot[r_dst] = eg.dst; reg_dirty[r_dst] = true; reg_next_use[r_dst] = dst_next[li]; slot_reg[eg.dst] = (int8_t)r_dst;
                    }
                }
                if (eg.dst2 >= 0 && r_dst2 >= 0) {
                    reg_slot[r_dst2] = eg.dst2; reg_dirty[r_dst2] = true; reg_next_use[r_dst2] = dst2_next[li]; slot_reg[eg.dst2] = (int8_t)r_dst2;
                }
            }

            for (int r = 0; r < NUM_CACHE; r++) {
                int s = reg_slot[r];
                if (s >= 0 && reg_dirty[r]) {
                    if (si == n_segs - 1) {
                        if (cc.slot_is_pinned_end[s]) { l_spills++; vex_rm_slot(0x7F, r, 0, s); }
                    } else {
                        if (reg_next_use[r] < INF) { l_spills++; vex_rm_slot(0x7F, r, 0, s); }
                    }
                }
            }

            if (si == n_segs - 1) {
                emit_u8(0xC5); emit_u8(0xF8); emit_u8(0x77); // vzeroupper
                if (use_disp8_ptrs) {
                    for (int r = 6; r <= 15; r++) load_xmm_rsp(r, (r - 6) * 16);
                    emit_u8(0x48); emit_u8(0x81); emit_u8(0xC4); emit_u32(168);
                    emit_u8(0x5F); emit_u8(0x5E); emit_u8(0x5D); emit_u8(0x5B);
                } else if (use_c5) {
                    for (int r = 6; r <= 15; r++) load_xmm_rsp(r, (r - 6) * 16);
                    emit_u8(0x48); emit_u8(0x81); emit_u8(0xC4); emit_u32(160);
                    emit_u8(0x5F);
                } else {
                    for (int r = 6; r <= 15; r++) load_xmm_rsp(r, (r - 6) * 16);
                    emit_u8(0x48); emit_u8(0x81); emit_u8(0xC4); emit_u32(168);
                }
                emit_u8(0xC3);
            }

            seg_b[si] = (size_t)(p - buf_base);
            seg_ld[si] = l_loads;
            seg_sp[si] = l_spills;
            seg_ds[si] = l_ds;
        }

        total_bytes = 0; total_loads = 0; total_spills = 0; total_direct_stores = 0;
        for (int si = 0; si < n_segs; si++) {
            total_bytes += seg_b[si];
            total_loads += seg_ld[si];
            total_spills += seg_sp[si];
            total_direct_stores += seg_ds[si];
        }
        size_t cap = (total_bytes + 4095) & ~(size_t)4095;
        void* mem = VirtualAlloc(nullptr, cap, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
        size_t off = 0;
        for (int si = 0; si < n_segs; si++) {
            memcpy((uint8_t*)mem + off, seg_bufs[si].get(), seg_b[si]);
            off += seg_b[si];
        }
        DWORD oldp = 0;
        VirtualProtect(mem, cap, PAGE_EXECUTE_READ, &oldp);
        FlushInstructionCache(GetCurrentProcess(), mem, total_bytes);
        segs.clear();
        segs.resize(1);
        segs[0].mem = mem;
        segs[0].cap = cap;
        segs[0].code_bytes = total_bytes;
        segs[0].fn = (Seg::Fn)mem;
        return true;
    }
};

static inline void transpose_32rows_u64(const uint64_t src[32], uint32_t dst[], bool only_low32, bool only_low16 = false) {
    __m256i a0 = _mm256_setr_epi64x(src[0], src[8], src[16], src[24]);
    __m256i a1 = _mm256_setr_epi64x(src[1], src[9], src[17], src[25]);
    __m256i a2 = _mm256_setr_epi64x(src[2], src[10], src[18], src[26]);
    __m256i a3 = _mm256_setr_epi64x(src[3], src[11], src[19], src[27]);
    __m256i a4 = _mm256_setr_epi64x(src[4], src[12], src[20], src[28]);
    __m256i a5 = _mm256_setr_epi64x(src[5], src[13], src[21], src[29]);
    __m256i a6 = _mm256_setr_epi64x(src[6], src[14], src[22], src[30]);
    __m256i a7 = _mm256_setr_epi64x(src[7], src[15], src[23], src[31]);

    __m256i b0 = _mm256_unpacklo_epi8(a0, a1), b1 = _mm256_unpackhi_epi8(a0, a1);
    __m256i b2 = _mm256_unpacklo_epi8(a2, a3), b3 = _mm256_unpackhi_epi8(a2, a3);
    __m256i b4 = _mm256_unpacklo_epi8(a4, a5), b5 = _mm256_unpackhi_epi8(a4, a5);
    __m256i b6 = _mm256_unpacklo_epi8(a6, a7), b7 = _mm256_unpackhi_epi8(a6, a7);

    __m256i c0 = _mm256_unpacklo_epi16(b0, b2), c2 = _mm256_unpacklo_epi16(b4, b6);
    __m256i c4 = _mm256_unpacklo_epi16(b1, b3), c6 = _mm256_unpacklo_epi16(b5, b7);
    __m256i d0 = _mm256_unpacklo_epi32(c0, c2), d1 = _mm256_unpackhi_epi32(c0, c2);
    __m256i d2 = _mm256_unpacklo_epi32(c4, c6), d3 = _mm256_unpackhi_epi32(c4, c6);
    __m256i y0[4] = {
        _mm256_unpacklo_epi64(d0, d2), _mm256_unpackhi_epi64(d0, d2),
        _mm256_unpacklo_epi64(d1, d3), _mm256_unpackhi_epi64(d1, d3)
    };
    int klim = only_low16 ? 2 : 4;
    for (int k = 0; k < klim; k++) {
        __m256i v_hi = y0[k], v_lo = _mm256_slli_epi16(v_hi, 4);
        dst[k * 8 + 7] = (uint32_t)_mm256_movemask_epi8(v_hi); dst[k * 8 + 3] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst[k * 8 + 6] = (uint32_t)_mm256_movemask_epi8(v_hi); dst[k * 8 + 2] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst[k * 8 + 5] = (uint32_t)_mm256_movemask_epi8(v_hi); dst[k * 8 + 1] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst[k * 8 + 4] = (uint32_t)_mm256_movemask_epi8(v_hi); dst[k * 8 + 0] = (uint32_t)_mm256_movemask_epi8(v_lo);
    }
    if (only_low32) return;

    __m256i c1 = _mm256_unpackhi_epi16(b0, b2), c3 = _mm256_unpackhi_epi16(b4, b6);
    __m256i c5 = _mm256_unpackhi_epi16(b1, b3), c7 = _mm256_unpackhi_epi16(b5, b7);
    __m256i d4 = _mm256_unpacklo_epi32(c1, c3), d5 = _mm256_unpackhi_epi32(c1, c3);
    __m256i d6 = _mm256_unpacklo_epi32(c5, c7), d7 = _mm256_unpackhi_epi32(c5, c7);
    __m256i y1[4] = {
        _mm256_unpacklo_epi64(d4, d6), _mm256_unpackhi_epi64(d4, d6),
        _mm256_unpacklo_epi64(d5, d7), _mm256_unpackhi_epi64(d5, d7)
    };
    for (int k = 0; k < klim; k++) {
        __m256i v_hi = y1[k], v_lo = _mm256_slli_epi16(v_hi, 4);
        dst[32 + k * 8 + 7] = (uint32_t)_mm256_movemask_epi8(v_hi); dst[32 + k * 8 + 3] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst[32 + k * 8 + 6] = (uint32_t)_mm256_movemask_epi8(v_hi); dst[32 + k * 8 + 2] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst[32 + k * 8 + 5] = (uint32_t)_mm256_movemask_epi8(v_hi); dst[32 + k * 8 + 1] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst[32 + k * 8 + 4] = (uint32_t)_mm256_movemask_epi8(v_hi); dst[32 + k * 8 + 0] = (uint32_t)_mm256_movemask_epi8(v_lo);
    }
}

static inline void tr32_avx_loads(const uint64_t src[32], uint32_t dst_lo[32], uint32_t dst_hi[32]) {
    auto tr4x4_load = [](const uint64_t* p, __m256i out[4]) {
        __m256i r0 = _mm256_loadu_si256((const __m256i*)(p + 0));
        __m256i r1 = _mm256_loadu_si256((const __m256i*)(p + 8));
        __m256i r2 = _mm256_loadu_si256((const __m256i*)(p + 16));
        __m256i r3 = _mm256_loadu_si256((const __m256i*)(p + 24));
        __m256i t0 = _mm256_unpacklo_epi64(r0, r1), t1 = _mm256_unpackhi_epi64(r0, r1);
        __m256i t2 = _mm256_unpacklo_epi64(r2, r3), t3 = _mm256_unpackhi_epi64(r2, r3);
        out[0] = _mm256_permute2x128_si256(t0, t2, 0x20);
        out[1] = _mm256_permute2x128_si256(t1, t3, 0x20);
        out[2] = _mm256_permute2x128_si256(t0, t2, 0x31);
        out[3] = _mm256_permute2x128_si256(t1, t3, 0x31);
    };
    __m256i A[8];
    tr4x4_load(src, A);
    tr4x4_load(src + 4, A + 4);
    __m256i b0 = _mm256_unpacklo_epi8(A[0], A[1]), b1 = _mm256_unpackhi_epi8(A[0], A[1]);
    __m256i b2 = _mm256_unpacklo_epi8(A[2], A[3]), b3 = _mm256_unpackhi_epi8(A[2], A[3]);
    __m256i b4 = _mm256_unpacklo_epi8(A[4], A[5]), b5 = _mm256_unpackhi_epi8(A[4], A[5]);
    __m256i b6 = _mm256_unpacklo_epi8(A[6], A[7]), b7 = _mm256_unpackhi_epi8(A[6], A[7]);
    __m256i c0 = _mm256_unpacklo_epi16(b0, b2), c2 = _mm256_unpacklo_epi16(b4, b6);
    __m256i c4 = _mm256_unpacklo_epi16(b1, b3), c6 = _mm256_unpacklo_epi16(b5, b7);
    __m256i d0 = _mm256_unpacklo_epi32(c0, c2), d1 = _mm256_unpackhi_epi32(c0, c2);
    __m256i d2 = _mm256_unpacklo_epi32(c4, c6), d3 = _mm256_unpackhi_epi32(c4, c6);
    __m256i y0[4] = {_mm256_unpacklo_epi64(d0,d2), _mm256_unpackhi_epi64(d0,d2), _mm256_unpacklo_epi64(d1,d3), _mm256_unpackhi_epi64(d1,d3)};
    for (int k = 0; k < 4; k++) {
        __m256i v_hi = y0[k], v_lo = _mm256_slli_epi16(v_hi, 4);
        dst_lo[k*8+7] = (uint32_t)_mm256_movemask_epi8(v_hi); dst_lo[k*8+3] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst_lo[k*8+6] = (uint32_t)_mm256_movemask_epi8(v_hi); dst_lo[k*8+2] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst_lo[k*8+5] = (uint32_t)_mm256_movemask_epi8(v_hi); dst_lo[k*8+1] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst_lo[k*8+4] = (uint32_t)_mm256_movemask_epi8(v_hi); dst_lo[k*8+0] = (uint32_t)_mm256_movemask_epi8(v_lo);
    }
    __m256i c1 = _mm256_unpackhi_epi16(b0, b2), c3 = _mm256_unpackhi_epi16(b4, b6);
    __m256i c5 = _mm256_unpackhi_epi16(b1, b3), c7 = _mm256_unpackhi_epi16(b5, b7);
    __m256i d4 = _mm256_unpacklo_epi32(c1, c3), d5 = _mm256_unpackhi_epi32(c1, c3);
    __m256i d6 = _mm256_unpacklo_epi32(c5, c7), d7 = _mm256_unpackhi_epi32(c5, c7);
    __m256i y1[4] = {_mm256_unpacklo_epi64(d4,d6), _mm256_unpackhi_epi64(d4,d6), _mm256_unpacklo_epi64(d5,d7), _mm256_unpackhi_epi64(d5,d7)};
    for (int k = 0; k < 4; k++) {
        __m256i v_hi = y1[k], v_lo = _mm256_slli_epi16(v_hi, 4);
        dst_hi[k*8+7] = (uint32_t)_mm256_movemask_epi8(v_hi); dst_hi[k*8+3] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst_hi[k*8+6] = (uint32_t)_mm256_movemask_epi8(v_hi); dst_hi[k*8+2] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst_hi[k*8+5] = (uint32_t)_mm256_movemask_epi8(v_hi); dst_hi[k*8+1] = (uint32_t)_mm256_movemask_epi8(v_lo);
        v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
        dst_hi[k*8+4] = (uint32_t)_mm256_movemask_epi8(v_hi); dst_hi[k*8+0] = (uint32_t)_mm256_movemask_epi8(v_lo);
    }
}


// Load 2 rows of 32 uint32_t (64 lanes) and transpose -> lo[32], hi[32] (for W<=32, N*2 unpack!)
static inline void tr32_2rows_avx(const uint32_t* d0, const uint32_t* d1, uint32_t lo_out[64], uint32_t hi_out[64]) {
    // Pack two 32-bit rows into 64-bit lanes cleanly in AVX2 registers, then use vpmovmskb!
    // Load 4x __m256i from d0 and d1 per 32 lanes (s=0..31 then s=32..63)
    for (int half = 0; half < 2; half++) {
        const uint32_t* p0 = d0 + half * 32;
        const uint32_t* p1 = d1 + half * 32;
        uint32_t* out = (half == 0) ? lo_out : hi_out;
        // 8 lanes per 256-bit reg: p0[0..7] & p1[0..7] -> interleave 32->64!
        auto load_pair4 = [&](int off, __m256i& u0, __m256i& u1) {
            __m256i a = _mm256_loadu_si256((const __m256i*)(p0 + off));
            __m256i b = _mm256_loadu_si256((const __m256i*)(p1 + off));
            __m256i lo = _mm256_unpacklo_epi32(a, b); // (0,0),(1,1),(4,4),(5,5) in lanes
            __m256i hi = _mm256_unpackhi_epi32(a, b); // (2,2),(3,3),(6,6),(7,7) in lanes
            u0 = _mm256_permute2x128_si256(lo, hi, 0x20); // 0,1,2,3
            u1 = _mm256_permute2x128_si256(lo, hi, 0x31); // 4,5,6,7
        };
        __m256i A[8];
        //Wait: tr32_avx_loads expects A[0..3] to be rows 0..3 of s=0..3 + s=8..11...
        // Actually simpler: store 4x256 into aligned buf? No, do tr4x4 directly on u0,u1!
        __m256i r0, r1, r2, r3, r4, r5, r6, r7;
        load_pair4(0, r0, r4);
        load_pair4(8, r1, r5);
        load_pair4(16, r2, r6);
        load_pair4(24, r3, r7);
        // Transpose 4x4 of 64-bit elements for r0..r3 -> A[0..3], and r4..r7 -> A[4..7]!
        auto tr4x4_regs = [](__m256i q0, __m256i q1, __m256i q2, __m256i q3, __m256i* o) {
            __m256i t0 = _mm256_unpacklo_epi64(q0, q1), t1 = _mm256_unpackhi_epi64(q0, q1);
            __m256i t2 = _mm256_unpacklo_epi64(q2, q3), t3 = _mm256_unpackhi_epi64(q2, q3);
            o[0] = _mm256_permute2x128_si256(t0, t2, 0x20);
            o[1] = _mm256_permute2x128_si256(t1, t3, 0x20);
            o[2] = _mm256_permute2x128_si256(t0, t2, 0x31);
            o[3] = _mm256_permute2x128_si256(t1, t3, 0x31);
        };
        tr4x4_regs(r0, r1, r2, r3, A);
        tr4x4_regs(r4, r5, r6, r7, A + 4);
        __m256i b0 = _mm256_unpacklo_epi8(A[0], A[1]), b1 = _mm256_unpackhi_epi8(A[0], A[1]);
        __m256i b2 = _mm256_unpacklo_epi8(A[2], A[3]), b3 = _mm256_unpackhi_epi8(A[2], A[3]);
        __m256i b4 = _mm256_unpacklo_epi8(A[4], A[5]), b5 = _mm256_unpackhi_epi8(A[4], A[5]);
        __m256i b6 = _mm256_unpacklo_epi8(A[6], A[7]), b7 = _mm256_unpackhi_epi8(A[6], A[7]);
        __m256i c0 = _mm256_unpacklo_epi16(b0, b2), c2 = _mm256_unpacklo_epi16(b4, b6);
        __m256i c4 = _mm256_unpacklo_epi16(b1, b3), c6 = _mm256_unpacklo_epi16(b5, b7);
        __m256i d0v = _mm256_unpacklo_epi32(c0, c2), d1v = _mm256_unpackhi_epi32(c0, c2);
        __m256i d2v = _mm256_unpacklo_epi32(c4, c6), d3v = _mm256_unpackhi_epi32(c4, c6);
        __m256i y0[4] = {_mm256_unpacklo_epi64(d0v,d2v), _mm256_unpackhi_epi64(d0v,d2v), _mm256_unpacklo_epi64(d1v,d3v), _mm256_unpackhi_epi64(d1v,d3v)};
        for (int k = 0; k < 4; k++) {
            __m256i v_hi = y0[k], v_lo = _mm256_slli_epi16(v_hi, 4);
            out[k*8+7] = (uint32_t)_mm256_movemask_epi8(v_hi); out[k*8+3] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[k*8+6] = (uint32_t)_mm256_movemask_epi8(v_hi); out[k*8+2] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[k*8+5] = (uint32_t)_mm256_movemask_epi8(v_hi); out[k*8+1] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[k*8+4] = (uint32_t)_mm256_movemask_epi8(v_hi); out[k*8+0] = (uint32_t)_mm256_movemask_epi8(v_lo);
        }
        __m256i c1 = _mm256_unpackhi_epi16(b0, b2), c3 = _mm256_unpackhi_epi16(b4, b6);
        __m256i c5 = _mm256_unpackhi_epi16(b1, b3), c7 = _mm256_unpackhi_epi16(b5, b7);
        __m256i d4v = _mm256_unpacklo_epi32(c1, c3), d5v = _mm256_unpackhi_epi32(c1, c3);
        __m256i d6v = _mm256_unpacklo_epi32(c5, c7), d7v = _mm256_unpackhi_epi32(c5, c7);
        __m256i y1[4] = {_mm256_unpacklo_epi64(d4v,d6v), _mm256_unpackhi_epi64(d4v,d6v), _mm256_unpacklo_epi64(d5v,d7v), _mm256_unpackhi_epi64(d5v,d7v)};
        for (int k = 0; k < 4; k++) {
            __m256i v_hi = y1[k], v_lo = _mm256_slli_epi16(v_hi, 4);
            out[32+k*8+7] = (uint32_t)_mm256_movemask_epi8(v_hi); out[32+k*8+3] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[32+k*8+6] = (uint32_t)_mm256_movemask_epi8(v_hi); out[32+k*8+2] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[32+k*8+5] = (uint32_t)_mm256_movemask_epi8(v_hi); out[32+k*8+1] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[32+k*8+4] = (uint32_t)_mm256_movemask_epi8(v_hi); out[32+k*8+0] = (uint32_t)_mm256_movemask_epi8(v_lo);
        }
    }
}


// Pack 4 rows of 64 uint16_t (row0..row3, bits 0..15) into 64x64 transpose (lo_out[0..63], hi_out[0..63])
// Bit b of row j ends up at index j*16 + b in lo_out (lanes 0..31) and hi_out (lanes 32..63)!
static inline void tr16_4rows_avx(const uint16_t* r0p, const uint16_t* r1p, const uint16_t* r2p, const uint16_t* r3p,
                                  uint32_t lo_out[64], uint32_t hi_out[64]) {
    auto tr4x4_regs = [](__m256i q0, __m256i q1, __m256i q2, __m256i q3, __m256i* o) {
        __m256i t0 = _mm256_unpacklo_epi64(q0, q1), t1 = _mm256_unpackhi_epi64(q0, q1);
        __m256i t2 = _mm256_unpacklo_epi64(q2, q3), t3 = _mm256_unpackhi_epi64(q2, q3);
        o[0] = _mm256_permute2x128_si256(t0, t2, 0x20);
        o[1] = _mm256_permute2x128_si256(t1, t3, 0x20);
        o[2] = _mm256_permute2x128_si256(t0, t2, 0x31);
        o[3] = _mm256_permute2x128_si256(t1, t3, 0x31);
    };
    for (int half = 0; half < 2; half++) {
        int off = half * 32;
        uint32_t* out = (half == 0) ? lo_out : hi_out;
        // Process 16 lanes at a time: off+0..15 and off+16..31!
        __m256i R[8];
        for (int blk = 0; blk < 2; blk++) {
            int o2 = off + blk * 16;
            __m256i a0 = _mm256_loadu_si256((const __m256i*)(r0p + o2)); // 16 x u16: [0..7 | 8..15]
            __m256i a1 = _mm256_loadu_si256((const __m256i*)(r1p + o2));
            __m256i a2 = _mm256_loadu_si256((const __m256i*)(r2p + o2));
            __m256i a3 = _mm256_loadu_si256((const __m256i*)(r3p + o2));
            // Pack (a0, a1) -> 32-bit pairs, (a2, a3) -> 32-bit pairs
            __m256i p01_l = _mm256_unpacklo_epi16(a0, a1); // (0..3 | 8..11)
            __m256i p01_h = _mm256_unpackhi_epi16(a0, a1); // (4..7 | 12..15)
            __m256i p23_l = _mm256_unpacklo_epi16(a2, a3);
            __m256i p23_h = _mm256_unpackhi_epi16(a2, a3);
            // Combine into 64-bit tuples (r0, r1, r2, r3) for lanes 0..3, 4..7, 8..11, 12..15:
            __m256i q0 = _mm256_unpacklo_epi32(p01_l, p23_l); // (0, 1 | 8, 9)
            __m256i q1 = _mm256_unpackhi_epi32(p01_l, p23_l); // (2, 3 | 10, 11)
            __m256i q2 = _mm256_unpacklo_epi32(p01_h, p23_h); // (4, 5 | 12, 13)
            __m256i q3 = _mm256_unpackhi_epi32(p01_h, p23_h); // (6, 7 | 14, 15)
            // Permute 128-bit halves so lanes are in order 0..3, 4..7, 8..11, 12..15:
            R[blk * 4 + 0] = _mm256_permute2x128_si256(q0, q1, 0x20); // 0, 1, 2, 3
            R[blk * 4 + 1] = _mm256_permute2x128_si256(q2, q3, 0x20); // 4, 5, 6, 7
            R[blk * 4 + 2] = _mm256_permute2x128_si256(q0, q1, 0x31); // 8, 9, 10, 11
            R[blk * 4 + 3] = _mm256_permute2x128_si256(q2, q3, 0x31); // 12, 13, 14, 15
        }
        // Now R[0], R[4], R[2], R[6] have indices {0..3, 16..19, 8..11, 24..27}! Wait:
        // Group 0: R[0]=(0..3), R[2]=(8..11), R[4]=(16..19), R[6]=(24..27) -> A[0..3]!
        // Group 1: R[1]=(4..7), R[3]=(12..15), R[5]=(20..23), R[7]=(28..31) -> A[4..7]!
        __m256i A[8];
        tr4x4_regs(R[0], R[2], R[4], R[6], A);
        tr4x4_regs(R[1], R[3], R[5], R[7], A + 4);
        __m256i b0 = _mm256_unpacklo_epi8(A[0], A[1]), b1 = _mm256_unpackhi_epi8(A[0], A[1]);
        __m256i b2 = _mm256_unpacklo_epi8(A[2], A[3]), b3 = _mm256_unpackhi_epi8(A[2], A[3]);
        __m256i b4 = _mm256_unpacklo_epi8(A[4], A[5]), b5 = _mm256_unpackhi_epi8(A[4], A[5]);
        __m256i b6 = _mm256_unpacklo_epi8(A[6], A[7]), b7 = _mm256_unpackhi_epi8(A[6], A[7]);
        __m256i c0 = _mm256_unpacklo_epi16(b0, b2), c2 = _mm256_unpacklo_epi16(b4, b6);
        __m256i c4 = _mm256_unpacklo_epi16(b1, b3), c6 = _mm256_unpacklo_epi16(b5, b7);
        __m256i d0v = _mm256_unpacklo_epi32(c0, c2), d1v = _mm256_unpackhi_epi32(c0, c2);
        __m256i d2v = _mm256_unpacklo_epi32(c4, c6), d3v = _mm256_unpackhi_epi32(c4, c6);
        __m256i y0[4] = {_mm256_unpacklo_epi64(d0v,d2v), _mm256_unpackhi_epi64(d0v,d2v), _mm256_unpacklo_epi64(d1v,d3v), _mm256_unpackhi_epi64(d1v,d3v)};
        for (int k = 0; k < 4; k++) {
            __m256i v_hi = y0[k], v_lo = _mm256_slli_epi16(v_hi, 4);
            out[k*8+7] = (uint32_t)_mm256_movemask_epi8(v_hi); out[k*8+3] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[k*8+6] = (uint32_t)_mm256_movemask_epi8(v_hi); out[k*8+2] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[k*8+5] = (uint32_t)_mm256_movemask_epi8(v_hi); out[k*8+1] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[k*8+4] = (uint32_t)_mm256_movemask_epi8(v_hi); out[k*8+0] = (uint32_t)_mm256_movemask_epi8(v_lo);
        }
        __m256i c1 = _mm256_unpackhi_epi16(b0, b2), c3 = _mm256_unpackhi_epi16(b4, b6);
        __m256i c5 = _mm256_unpackhi_epi16(b1, b3), c7 = _mm256_unpackhi_epi16(b5, b7);
        __m256i d4v = _mm256_unpacklo_epi32(c1, c3), d5v = _mm256_unpackhi_epi32(c1, c3);
        __m256i d6v = _mm256_unpacklo_epi32(c5, c7), d7v = _mm256_unpackhi_epi32(c5, c7);
        __m256i y1[4] = {_mm256_unpacklo_epi64(d4v,d6v), _mm256_unpackhi_epi64(d4v,d6v), _mm256_unpacklo_epi64(d5v,d7v), _mm256_unpackhi_epi64(d5v,d7v)};
        for (int k = 0; k < 4; k++) {
            __m256i v_hi = y1[k], v_lo = _mm256_slli_epi16(v_hi, 4);
            out[32+k*8+7] = (uint32_t)_mm256_movemask_epi8(v_hi); out[32+k*8+3] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[32+k*8+6] = (uint32_t)_mm256_movemask_epi8(v_hi); out[32+k*8+2] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[32+k*8+5] = (uint32_t)_mm256_movemask_epi8(v_hi); out[32+k*8+1] = (uint32_t)_mm256_movemask_epi8(v_lo);
            v_hi = _mm256_add_epi8(v_hi, v_hi); v_lo = _mm256_add_epi8(v_lo, v_lo);
            out[32+k*8+4] = (uint32_t)_mm256_movemask_epi8(v_hi); out[32+k*8+0] = (uint32_t)_mm256_movemask_epi8(v_lo);
        }
    }
}

static inline void transpose_64x64_split(const uint64_t in[64], uint32_t lo[64], uint32_t hi[64]) {
    transpose_32rows_u64(in, lo, false);
    transpose_32rows_u64(in + 32, hi, false);
}

static inline void transpose_64x64(const uint64_t in[64], uint64_t out[64]) {
    alignas(32) uint32_t lo[64], hi[64];
    transpose_64x64_split(in, lo, hi);
    for (int i = 0; i < 64; i++) out[i] = (uint64_t)lo[i] | ((uint64_t)hi[i] << 32);
}

static inline void transpose_64x32(const uint64_t in[64], uint64_t out[32]) {
    alignas(32) uint32_t lo[32], hi[32];
    transpose_32rows_u64(in, lo, true);
    transpose_32rows_u64(in + 32, hi, true);
    for (int i = 0; i < 32; i++) out[i] = (uint64_t)lo[i] | ((uint64_t)hi[i] << 32);
}

static inline void transpose_64x16(const uint64_t in[64], uint64_t out[16]) {
    alignas(32) uint32_t lo[32], hi[32];
    transpose_32rows_u64(in, lo, true, true);
    transpose_32rows_u64(in + 32, hi, true, true);
    for (int i = 0; i < 16; i++) out[i] = (uint64_t)lo[i] | ((uint64_t)hi[i] << 32);
}

static inline void eval_rf_reads_scalar(const CompiledCircuit& cc, uint64_t* sig, uint64_t* ff_cur,
                                        uint64_t* rf_words, int cnt) {
    const int N = cc.rf.N, W = cc.rf.W, D = cc.rf.D;
    const int P = (int)cc.rf.ports.size();
    const int* ff_flat = cc.rf.ff_idx_flat.data();
    if (!cc.rf.write_active) {
        for (int s = 0; s < cnt; s++) {
            uint64_t smask = 1ULL << s;
            for (int r = 0; r < N; r++) {
                uint64_t wval = 0;
                for (int b = 0; b < W; b++) if (ff_cur[ff_flat[r * W + b]] & smask) wval |= (1ULL << b);
                rf_words[(size_t)s * N + r] = wval;
            }
        }
    } else if (cc.rf.num_unpack_ffs > 0) {
        for (int r = 0; r < N; r++) {
            for (int b = 0; b < W; b++) {
                if (!cc.rf.ff_need_unpack[r * W + b]) continue;
                uint64_t v = 0;
                for (int s = 0; s < cnt; s++) if ((rf_words[(size_t)s * N + r] >> b) & 1ULL) v |= (1ULL << s);
                ff_cur[ff_flat[r * W + b]] = v;
            }
        }
    }
    uint8_t raddr[64];
    for (int p = 0; p < P; p++) {
        const auto& pr = cc.rf.ports[p];
        for (int s = 0; s < cnt; s++) {
            uint8_t addr = 0; uint64_t smask = 1ULL << s;
            for (int d = 0; d < D; d++) {
                uint64_t v = pr.sels[d].is_ff ? ff_cur[pr.sels[d].buf_idx] : sig[pr.sels[d].buf_idx];
                if (v & smask) addr |= (uint8_t)(1u << d);
            }
            raddr[s] = addr;
        }
        if (pr.has_full) {
            for (int b = 0; b < W; b++) {
                int slot = pr.full_sig_slot[b];
                if (slot < 0) continue;
                uint64_t outv = 0;
                for (int s = 0; s < cnt; s++) if ((rf_words[(size_t)s * N + raddr[s]] >> b) & 1ULL) outv |= (1ULL << s);
                sig[slot] = outv;
            }
        }
        for (int gi = cc.rf.port_grp_head[p]; gi < cc.rf.port_grp_head[p + 1]; gi++) {
            const auto& gp = cc.rf.port_grps[gi];
            for (uint32_t ti = gp.tap_beg; ti < gp.tap_end; ti++) {
                const auto& tp = cc.rf.grp_taps[ti];
                uint64_t outv = 0;
                for (int s = 0; s < cnt; s++) {
                    int row = (int)gp.base | ((int)raddr[s] & (int)gp.mask);
                    if ((rf_words[(size_t)s * N + row] >> tp.bit) & 1ULL) outv |= (1ULL << s);
                }
                sig[tp.sig_slot] = outv;
            }
        }
    }
}

static inline void eval_rf_writes_scalar(const CompiledCircuit& cc, const uint64_t* sig, const uint64_t* ff_cur,
                                         uint64_t* rf_words, int cnt) {
    const int N = cc.rf.N, W = cc.rf.W, D = cc.rf.D;
    const int Pw = (int)cc.rf.wports.size();
    auto read_src = [&](RFSelSource src, uint8_t inv) -> uint64_t {
        uint64_t v = src.is_ff ? ff_cur[src.buf_idx] : sig[src.buf_idx];
        return inv ? ~v : v;
    };
    for (int p = Pw - 1; p >= 0; p--) {
        const auto& wp = cc.rf.wports[p];
        uint64_t we_v = read_src(wp.we_src, wp.we_inv);
        if (!we_v) continue;
        uint64_t av[8], dv[64];
        for (int d = 0; d < D; d++) av[d] = read_src(wp.addr_src[d], wp.addr_inv[d]);
        for (int b = 0; b < W; b++) dv[b] = read_src(wp.data_src[b], wp.data_inv[b]);
        for (int s = 0; s < cnt; s++) {
            if (!((we_v >> s) & 1ULL)) continue;
            uint8_t code = 0;
            for (int d = 0; d < D; d++) if ((av[d] >> s) & 1ULL) code |= (uint8_t)(1u << d);
            uint8_t row = wp.code_to_row[code];
            uint64_t wval = 0;
            for (int b = 0; b < W; b++) if ((dv[b] >> s) & 1ULL) wval |= (1ULL << b);
            rf_words[(size_t)s * N + row] = wval;
        }
    }
}

static inline void tr_4vec_32(const __m256i y0, const __m256i y1, const __m256i y2, const __m256i y3,
                             uint32_t out32[32], int n_bits) {
    const __m256i vshuf = _mm256_setr_epi8(
        0,4,8,12, 1,5,9,13, 2,6,10,14, 3,7,11,15,
        0,4,8,12, 1,5,9,13, 2,6,10,14, 3,7,11,15);
    __m256i b0 = _mm256_shuffle_epi8(y0, vshuf);
    __m256i b1 = _mm256_shuffle_epi8(y1, vshuf);
    __m256i b2 = _mm256_shuffle_epi8(y2, vshuf);
    __m256i b3 = _mm256_shuffle_epi8(y3, vshuf);
    __m256i p0 = _mm256_permute2x128_si256(b0, b1, 0x20);
    __m256i p1 = _mm256_permute2x128_si256(b0, b1, 0x31);
    __m256i p2 = _mm256_permute2x128_si256(b2, b3, 0x20);
    __m256i p3 = _mm256_permute2x128_si256(b2, b3, 0x31);
    __m256i q0 = _mm256_unpacklo_epi32(p0, p1);
    __m256i q2 = _mm256_unpacklo_epi32(p2, p3);
    __m256i t0 = _mm256_permute2x128_si256(q0, q2, 0x20);
    __m256i t1 = _mm256_permute2x128_si256(q0, q2, 0x31);
    __m256i Z0 = _mm256_unpacklo_epi64(t0, t1);
    out32[7] = (uint32_t)_mm256_movemask_epi8(Z0); Z0 = _mm256_add_epi8(Z0, Z0);
    out32[6] = (uint32_t)_mm256_movemask_epi8(Z0); Z0 = _mm256_add_epi8(Z0, Z0);
    out32[5] = (uint32_t)_mm256_movemask_epi8(Z0); Z0 = _mm256_add_epi8(Z0, Z0);
    out32[4] = (uint32_t)_mm256_movemask_epi8(Z0); Z0 = _mm256_add_epi8(Z0, Z0);
    out32[3] = (uint32_t)_mm256_movemask_epi8(Z0); Z0 = _mm256_add_epi8(Z0, Z0);
    out32[2] = (uint32_t)_mm256_movemask_epi8(Z0); Z0 = _mm256_add_epi8(Z0, Z0);
    out32[1] = (uint32_t)_mm256_movemask_epi8(Z0); Z0 = _mm256_add_epi8(Z0, Z0);
    out32[0] = (uint32_t)_mm256_movemask_epi8(Z0);
    if (n_bits > 8) {
        __m256i Z1 = _mm256_unpackhi_epi64(t0, t1);
        out32[15] = (uint32_t)_mm256_movemask_epi8(Z1); Z1 = _mm256_add_epi8(Z1, Z1);
        out32[14] = (uint32_t)_mm256_movemask_epi8(Z1); Z1 = _mm256_add_epi8(Z1, Z1);
        out32[13] = (uint32_t)_mm256_movemask_epi8(Z1); Z1 = _mm256_add_epi8(Z1, Z1);
        out32[12] = (uint32_t)_mm256_movemask_epi8(Z1); Z1 = _mm256_add_epi8(Z1, Z1);
        out32[11] = (uint32_t)_mm256_movemask_epi8(Z1); Z1 = _mm256_add_epi8(Z1, Z1);
        out32[10] = (uint32_t)_mm256_movemask_epi8(Z1); Z1 = _mm256_add_epi8(Z1, Z1);
        out32[9]  = (uint32_t)_mm256_movemask_epi8(Z1); Z1 = _mm256_add_epi8(Z1, Z1);
        out32[8]  = (uint32_t)_mm256_movemask_epi8(Z1);
    }
    if (n_bits > 16) {
        __m256i q1 = _mm256_unpackhi_epi32(p0, p1);
        __m256i q3 = _mm256_unpackhi_epi32(p2, p3);
        __m256i t2 = _mm256_permute2x128_si256(q1, q3, 0x20);
        __m256i t3 = _mm256_permute2x128_si256(q1, q3, 0x31);
        __m256i Z2 = _mm256_unpacklo_epi64(t2, t3);
        out32[23] = (uint32_t)_mm256_movemask_epi8(Z2); Z2 = _mm256_add_epi8(Z2, Z2);
        out32[22] = (uint32_t)_mm256_movemask_epi8(Z2); Z2 = _mm256_add_epi8(Z2, Z2);
        out32[21] = (uint32_t)_mm256_movemask_epi8(Z2); Z2 = _mm256_add_epi8(Z2, Z2);
        out32[20] = (uint32_t)_mm256_movemask_epi8(Z2); Z2 = _mm256_add_epi8(Z2, Z2);
        out32[19] = (uint32_t)_mm256_movemask_epi8(Z2); Z2 = _mm256_add_epi8(Z2, Z2);
        out32[18] = (uint32_t)_mm256_movemask_epi8(Z2); Z2 = _mm256_add_epi8(Z2, Z2);
        out32[17] = (uint32_t)_mm256_movemask_epi8(Z2); Z2 = _mm256_add_epi8(Z2, Z2);
        out32[16] = (uint32_t)_mm256_movemask_epi8(Z2);
        if (n_bits > 24) {
            __m256i Z3 = _mm256_unpackhi_epi64(t2, t3);
            out32[31] = (uint32_t)_mm256_movemask_epi8(Z3); Z3 = _mm256_add_epi8(Z3, Z3);
            out32[30] = (uint32_t)_mm256_movemask_epi8(Z3); Z3 = _mm256_add_epi8(Z3, Z3);
            out32[29] = (uint32_t)_mm256_movemask_epi8(Z3); Z3 = _mm256_add_epi8(Z3, Z3);
            out32[28] = (uint32_t)_mm256_movemask_epi8(Z3); Z3 = _mm256_add_epi8(Z3, Z3);
            out32[27] = (uint32_t)_mm256_movemask_epi8(Z3); Z3 = _mm256_add_epi8(Z3, Z3);
            out32[26] = (uint32_t)_mm256_movemask_epi8(Z3); Z3 = _mm256_add_epi8(Z3, Z3);
            out32[25] = (uint32_t)_mm256_movemask_epi8(Z3); Z3 = _mm256_add_epi8(Z3, Z3);
            out32[24] = (uint32_t)_mm256_movemask_epi8(Z3);
        }
    }
}

static void eval_rf_reads_256(const CompiledCircuit& cc, __m256i* sig, __m256i* ff_cur,
                              uint32_t* rf32_base, uint8_t* raddr_ps, uint64_t* rf_dirty, int cyc_par) {
    const int N = cc.rf.N, W = cc.rf.W, D = cc.rf.D, stride_w = cc.rf.stride_w;
    const int P = (int)cc.rf.ports.size();
    const int* ff_flat = cc.rf.ff_idx_flat.data();
    const size_t chunk_u32 = cc.rf.write_active ? (size_t)N * 64 * stride_w : 0;

    alignas(32) uint64_t tin[64], tout[64];
    alignas(32) uint32_t lo_a[64], hi_a[64];
    alignas(32) uint32_t lo4[4][64], hi4[4][64];

    if (cc.rf.write_active) {
        constexpr bool use_dirty = true;
        const bool use_wouter = (W <= 32);
        constexpr bool use_avx_unp = true;
        constexpr bool use_gather = true;

        if (cc.rf.num_unpack_ffs > 0) {
            uint64_t dirty_any[4] = {~0ULL, ~0ULL, ~0ULL, ~0ULL};
            if (use_dirty) {
                uint64_t* my_d = rf_dirty + cyc_par * 16;
                for (int k = 0; k < 4; k++) {
                    dirty_any[k] = my_d[0 * 4 + k] | my_d[1 * 4 + k] | my_d[2 * 4 + k] | my_d[3 * 4 + k];
                    my_d[0 * 4 + k] = my_d[1 * 4 + k] = my_d[2 * 4 + k] = my_d[3 * 4 + k] = 0;
                }
            }
            if (W <= 16) {
                for (int r = 0; r < N; r += 4) {
                    uint64_t rmask = (dirty_any[r >> 6] >> (r & 63)) & 0xFULL;
                    if (!rmask) continue;
                    for (int w = 0; w < 4; w++) {
                        const uint16_t* rf16 = (const uint16_t*)(rf32_base + w * chunk_u32);
                        const uint16_t* d0 = rf16 + (r + 0) * 64; const uint16_t* d1 = rf16 + (r + 1) * 64;
                        const uint16_t* d2 = rf16 + (r + 2) * 64; const uint16_t* d3 = rf16 + (r + 3) * 64;
                        if (use_avx_unp) {
                            tr16_4rows_avx(d0, d1, d2, d3, lo4[w], hi4[w]);
                        } else {
                            for (int s = 0; s < 64; s++) tin[s] = (uint64_t)d0[s] | ((uint64_t)d1[s] << 16) | ((uint64_t)d2[s] << 32) | ((uint64_t)d3[s] << 48);
                            transpose_64x64_split(tin, lo4[w], hi4[w]);
                        }
                    }
                    for (int j = 0; j < 4; j++) {
                        if (!((rmask >> j) & 1ULL)) continue;
                        const int* row_ffs = &ff_flat[(r + j) * W];
                        const uint8_t* need = &cc.rf.ff_need_unpack[(r + j) * W];
                        for (int b = 0; b < W; b++) {
                            if (need[b]) {
                                int k = j * 16 + b;
                                _mm256_store_si256(&ff_cur[row_ffs[b]], _mm256_set_epi32(
                                    (int)hi4[3][k], (int)lo4[3][k], (int)hi4[2][k], (int)lo4[2][k],
                                    (int)hi4[1][k], (int)lo4[1][k], (int)hi4[0][k], (int)lo4[0][k]));
                            }
                        }
                    }
                }
            } else if (W <= 32) {
                for (int r = 0; r < N; r += 2) {
                    uint64_t rmask = (dirty_any[r >> 6] >> (r & 63)) & 0x3ULL;
                    if (!rmask) continue;
                    for (int w = 0; w < 4; w++) {
                        const uint32_t* rf32 = rf32_base + w * chunk_u32;
                        if (use_avx_unp) {
                            tr32_2rows_avx(rf32 + r * 64, rf32 + (r + 1) * 64, lo4[w], hi4[w]);
                        } else {
                            const uint32_t* d0 = rf32 + (r + 0) * 64; const uint32_t* d1 = rf32 + (r + 1) * 64;
                            for (int s = 0; s < 64; s++) tin[s] = (uint64_t)d0[s] | ((uint64_t)d1[s] << 32);
                            transpose_64x64_split(tin, lo4[w], hi4[w]);
                        }
                    }
                    for (int j = 0; j < 2; j++) {
                        if (!((rmask >> j) & 1ULL)) continue;
                        const int* row_ffs = &ff_flat[(r + j) * W];
                        const uint8_t* need = &cc.rf.ff_need_unpack[(r + j) * W];
                        for (int b = 0; b < W; b++) {
                            if (need[b]) {
                                int k = j * 32 + b;
                                _mm256_store_si256(&ff_cur[row_ffs[b]], _mm256_set_epi32(
                                    (int)hi4[3][k], (int)lo4[3][k], (int)hi4[2][k], (int)lo4[2][k],
                                    (int)hi4[1][k], (int)lo4[1][k], (int)hi4[0][k], (int)lo4[0][k]));
                            }
                        }
                    }
                }
            } else {
                for (int r = 0; r < N; r++) {
                    if (!((dirty_any[r >> 6] >> (r & 63)) & 1ULL)) continue;
                    for (int w = 0; w < 4; w++) {
                        const uint64_t* rf64 = (const uint64_t*)(rf32_base + w * chunk_u32) + r * 64;
                        tr32_avx_loads(rf64, lo4[w], hi4[w]);
                        tr32_avx_loads(rf64 + 32, lo4[w] + 32, hi4[w] + 32);
                    }
                    const int* row_ffs = &ff_flat[r * W];
                    const uint8_t* need = &cc.rf.ff_need_unpack[r * W];
                    for (int b = 0; b < 32; b++) {
                        if (need[b]) {
                            _mm256_store_si256(&ff_cur[row_ffs[b]], _mm256_set_epi32(
                                (int)lo4[3][32 + b], (int)lo4[3][b], (int)lo4[2][32 + b], (int)lo4[2][b],
                                (int)lo4[1][32 + b], (int)lo4[1][b], (int)lo4[0][32 + b], (int)lo4[0][b]));
                        }
                    }
                    for (int b = 32; b < W; b++) {
                        if (need[b]) {
                            int b2 = b - 32;
                            _mm256_store_si256(&ff_cur[row_ffs[b]], _mm256_set_epi32(
                                (int)hi4[3][32 + b2], (int)hi4[3][b2], (int)hi4[2][32 + b2], (int)hi4[2][b2],
                                (int)hi4[1][32 + b2], (int)hi4[1][b2], (int)hi4[0][32 + b2], (int)hi4[0][b2]));
                        }
                    }
                }
            }
        }

        auto gather_full_w32 = [&](const uint32_t* rf32, const uint16_t* rf16, const uint32_t* rp, int sh_p,
                                   uint32_t out_lo[32], uint32_t out_hi[32]) {
            const __m256i mask255 = _mm256_set1_epi32(0xFF);
            auto load32_half = [&](int ofs, uint32_t out32[32]) {
                __m256i y0, y1, y2, y3;
                if (W <= 16) {
                    auto g = [&](int o) {
                        __m256i rv = _mm256_load_si256((const __m256i*)(rp + o));
                        __m256i row = _mm256_and_si256(_mm256_srli_epi32(rv, sh_p), mask255);
                        __m256i idx = _mm256_add_epi32(_mm256_slli_epi32(row, 6), _mm256_setr_epi32(o,o+1,o+2,o+3,o+4,o+5,o+6,o+7));
                        return _mm256_i32gather_epi32((const int*)rf16, idx, 2);
                    };
                    y0 = g(ofs); y1 = g(ofs + 8); y2 = g(ofs + 16); y3 = g(ofs + 24);
                } else {
                    auto g = [&](int o) {
                        __m256i rv = _mm256_load_si256((const __m256i*)(rp + o));
                        __m256i row = _mm256_and_si256(_mm256_srli_epi32(rv, sh_p), mask255);
                        __m256i idx = _mm256_add_epi32(_mm256_slli_epi32(row, 6), _mm256_setr_epi32(o,o+1,o+2,o+3,o+4,o+5,o+6,o+7));
                        return _mm256_i32gather_epi32((const int*)rf32, idx, 4);
                    };
                    y0 = g(ofs); y1 = g(ofs + 8); y2 = g(ofs + 16); y3 = g(ofs + 24);
                }
                tr_4vec_32(y0, y1, y2, y3, out32, W);
            };
            load32_half(0, out_lo);
            load32_half(32, out_hi);
        };

        auto gather_grp_w32 = [&](const uint32_t* rf32, const uint16_t* rf16, const uint32_t* rp, int sh_p,
                                  uint8_t base_r, uint8_t mask_r, uint8_t half_r, int max_b,
                                  uint32_t out_lo[32], uint32_t out_hi[32]) {
            const __m256i mask_v = _mm256_set1_epi32((int)mask_r);
            const __m256i base_v = _mm256_set1_epi32((int)base_r);
            auto load32_half = [&](int ofs, uint32_t out32[32]) {
                __m256i y0, y1, y2, y3;
                if (W <= 16) {
                    auto g = [&](int o) {
                        __m256i rv = _mm256_load_si256((const __m256i*)(rp + o));
                        __m256i row = _mm256_or_si256(base_v, _mm256_and_si256(_mm256_srli_epi32(rv, sh_p), mask_v));
                        __m256i idx = _mm256_add_epi32(_mm256_slli_epi32(row, 6), _mm256_setr_epi32(o,o+1,o+2,o+3,o+4,o+5,o+6,o+7));
                        return _mm256_i32gather_epi32((const int*)rf16, idx, 2);
                    };
                    y0 = g(ofs); y1 = g(ofs + 8); y2 = g(ofs + 16); y3 = g(ofs + 24);
                } else if (stride_w == 1) {
                    auto g = [&](int o) {
                        __m256i rv = _mm256_load_si256((const __m256i*)(rp + o));
                        __m256i row = _mm256_or_si256(base_v, _mm256_and_si256(_mm256_srli_epi32(rv, sh_p), mask_v));
                        __m256i idx = _mm256_add_epi32(_mm256_slli_epi32(row, 6), _mm256_setr_epi32(o,o+1,o+2,o+3,o+4,o+5,o+6,o+7));
                        return _mm256_i32gather_epi32((const int*)rf32, idx, 4);
                    };
                    y0 = g(ofs); y1 = g(ofs + 8); y2 = g(ofs + 16); y3 = g(ofs + 24);
                } else {
                    const uint32_t* r32h = rf32 + (int)half_r;
                    auto g = [&](int o) {
                        __m256i rv = _mm256_load_si256((const __m256i*)(rp + o));
                        __m256i row = _mm256_or_si256(base_v, _mm256_and_si256(_mm256_srli_epi32(rv, sh_p), mask_v));
                        __m256i idx = _mm256_slli_epi32(_mm256_add_epi32(_mm256_slli_epi32(row, 6), _mm256_setr_epi32(o,o+1,o+2,o+3,o+4,o+5,o+6,o+7)), 1);
                        return _mm256_i32gather_epi32((const int*)r32h, idx, 4);
                    };
                    y0 = g(ofs); y1 = g(ofs + 8); y2 = g(ofs + 16); y3 = g(ofs + 24);
                }
                tr_4vec_32(y0, y1, y2, y3, out32, max_b + 1);
            };
            load32_half(0, out_lo);
            load32_half(32, out_hi);
        };

        alignas(32) uint32_t rp4_all[4][16][64];
        alignas(32) uint32_t rp4[4][64];
        alignas(32) uint32_t gwords[64];
        if (use_wouter && P <= 64) {
            for (int w = 0; w < 4; w++) {
                for (int p0 = 0; p0 < P; p0 += 4) {
                    int np = std::min(4, P - p0);
                    memset(tin, 0, 32 * sizeof(uint64_t));
                    for (int k = 0; k < np; k++) {
                        const auto& sels = cc.rf.ports[p0 + k].sels;
                        for (int d = 0; d < D; d++) {
                            const __m256i* ptr = sels[d].is_ff ? &ff_cur[sels[d].buf_idx] : &sig[sels[d].buf_idx];
                            tin[k * 8 + d] = ((const uint64_t*)ptr)[w];
                        }
                    }
                    transpose_32rows_u64(tin, rp4_all[w][p0 >> 2], false);
                }
            }

            for (int w = 3; w >= 0; w--) {
                const uint32_t* rf32 = rf32_base + w * chunk_u32;
                const uint16_t* rf16 = (const uint16_t*)rf32;
                const uint64_t* rf64 = (const uint64_t*)rf32;
                for (int p = 0; p < P; p++) {
                    const auto& pr = cc.rf.ports[p];
                    const uint32_t* rp = rp4_all[w][p >> 2];
                    const int sh_p = (p & 3) * 8;
                    if (pr.has_full) {
                        if (use_gather && W <= 32) {
                            gather_full_w32(rf32, rf16, rp, sh_p, lo_a, hi_a);
                        } else if (W <= 16) {
                            for (int s = 0; s < 64; s++) tin[s] = rf16[(int)((rp[s] >> sh_p) & 0xFFu) * 64 + s];
                            transpose_32rows_u64(tin, lo_a, true, true);
                            transpose_32rows_u64(tin + 32, hi_a, true, true);
                        } else if (stride_w == 1) {
                            for (int s = 0; s < 64; s++) tin[s] = rf32[(int)((rp[s] >> sh_p) & 0xFFu) * 64 + s];
                            transpose_32rows_u64(tin, lo_a, true);
                            transpose_32rows_u64(tin + 32, hi_a, true);
                        } else {
                            for (int s = 0; s < 64; s++) tin[s] = rf64[(int)((rp[s] >> sh_p) & 0xFFu) * 64 + s];
                            transpose_64x64_split(tin, lo_a, hi_a);
                        }
                        for (int b = 0; b < W; b++) {
                            int slot = pr.full_sig_slot[b];
                            if (slot >= 0) ((uint64_t*)&sig[slot])[w] = (uint64_t)lo_a[b] | ((uint64_t)hi_a[b] << 32);
                        }
                    }
                    int g0 = cc.rf.port_grp_head[p], g1 = cc.rf.port_grp_head[p + 1];
                    for (int gi = g0; gi < g1; gi++) {
                        const auto& gp = cc.rf.port_grps[gi];
                        uint32_t n_taps = gp.tap_end - gp.tap_beg;
                        if (n_taps == 1) {
                            const auto& tp = cc.rf.grp_taps[gp.tap_beg];
                            int b_off = tp.bit;
                            uint64_t acc = 0;
                            if (W <= 16) {
                                for (int s = 0; s < 64; s++) acc |= (uint64_t)((rf16[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> b_off) & 1u) << s;
                            } else if (stride_w == 1) {
                                for (int s = 0; s < 64; s++) acc |= (uint64_t)((rf32[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> b_off) & 1u) << s;
                            } else {
                                for (int s = 0; s < 64; s++) acc |= ((rf64[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> b_off) & 1ULL) << s;
                            }
                            ((uint64_t*)&sig[tp.sig_slot])[w] = acc;
                        } else if (use_gather) {
                            int max_b = 0;
                            for (uint32_t ti = gp.tap_beg; ti < gp.tap_end; ti++) {
                                int lb = cc.rf.grp_taps[ti].bit & 31;
                                if (lb > max_b) max_b = lb;
                            }
                            gather_grp_w32(rf32, rf16, rp, sh_p, gp.base, gp.mask, gp.half, max_b, lo_a, hi_a);
                            for (uint32_t ti = gp.tap_beg; ti < gp.tap_end; ti++) {
                                const auto& tp = cc.rf.grp_taps[ti];
                                int lb = tp.bit & 31;
                                ((uint64_t*)&sig[tp.sig_slot])[w] = (uint64_t)lo_a[lb] | ((uint64_t)hi_a[lb] << 32);
                            }
                        } else {
                            if (W <= 16) {
                                for (int s = 0; s < 64; s++) gwords[s] = rf16[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s];
                            } else if (stride_w == 1) {
                                for (int s = 0; s < 64; s++) gwords[s] = rf32[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s];
                            } else {
                                const int sh32 = gp.half * 32;
                                for (int s = 0; s < 64; s++) gwords[s] = (uint32_t)(rf64[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> sh32);
                            }
                            __m256i words[8];
                            for (int g = 0; g < 8; g++) words[g] = _mm256_load_si256((const __m256i*)&gwords[g * 8]);
                            for (uint32_t ti = gp.tap_beg; ti < gp.tap_end; ti++) {
                                const auto& tp = cc.rf.grp_taps[ti];
                                const int sh = 31 - (tp.bit & 31);
                                uint64_t out64 = 0;
                                for (int g = 0; g < 8; g++) {
                                    uint32_t m8 = (uint32_t)_mm256_movemask_ps(_mm256_castsi256_ps(_mm256_slli_epi32(words[g], sh)));
                                    out64 |= ((uint64_t)m8) << (g * 8);
                                }
                                ((uint64_t*)&sig[tp.sig_slot])[w] = out64;
                            }
                        }
                    }
                }
            }
            return;
        }

        for (int p0 = 0; p0 < P; p0 += 4) {
            int np = std::min(4, P - p0);
            for (int w = 0; w < 4; w++) {
                memset(tin, 0, 32 * sizeof(uint64_t));
                for (int k = 0; k < np; k++) {
                    const auto& sels = cc.rf.ports[p0 + k].sels;
                    for (int d = 0; d < D; d++) {
                        const __m256i* ptr = sels[d].is_ff ? &ff_cur[sels[d].buf_idx] : &sig[sels[d].buf_idx];
                        tin[k * 8 + d] = ((const uint64_t*)ptr)[w];
                    }
                }
                transpose_32rows_u64(tin, rp4[w], false);
            }

            for (int k = 0; k < np; k++) {
                int p = p0 + k;
                const auto& pr = cc.rf.ports[p];
                const int sh_p = k * 8;
                if (pr.has_full) {
                    if (use_gather && W <= 32) {
                        for (int w = 0; w < 4; w++) {
                            const uint32_t* rf32 = rf32_base + w * chunk_u32;
                            gather_full_w32(rf32, (const uint16_t*)rf32, rp4[w], sh_p, lo4[w], hi4[w]);
                        }
                    } else if (W <= 16) {
                        for (int w = 0; w < 4; w++) {
                            const uint16_t* rf16 = (const uint16_t*)(rf32_base + w * chunk_u32);
                            const uint32_t* rp = rp4[w];
                            for (int s = 0; s < 64; s++) tin[s] = rf16[(int)((rp[s] >> sh_p) & 0xFFu) * 64 + s];
                            transpose_32rows_u64(tin, lo4[w], true, true);
                            transpose_32rows_u64(tin + 32, hi4[w], true, true);
                        }
                    } else if (stride_w == 1) {
                        for (int w = 0; w < 4; w++) {
                            const uint32_t* rf32 = rf32_base + w * chunk_u32;
                            const uint32_t* rp = rp4[w];
                            for (int s = 0; s < 64; s++) tin[s] = rf32[(int)((rp[s] >> sh_p) & 0xFFu) * 64 + s];
                            transpose_32rows_u64(tin, lo4[w], true);
                            transpose_32rows_u64(tin + 32, hi4[w], true);
                        }
                    } else {
                        for (int w = 0; w < 4; w++) {
                            const uint64_t* rf64 = (const uint64_t*)(rf32_base + w * chunk_u32);
                            const uint32_t* rp = rp4[w];
                            for (int s = 0; s < 64; s++) tin[s] = rf64[(int)((rp[s] >> sh_p) & 0xFFu) * 64 + s];
                            transpose_64x64_split(tin, lo4[w], hi4[w]);
                        }
                    }
                    for (int b = 0; b < W; b++) {
                        int slot = pr.full_sig_slot[b];
                        if (slot >= 0) {
                            _mm256_store_si256(&sig[slot], _mm256_set_epi32(
                                (int)hi4[3][b], (int)lo4[3][b], (int)hi4[2][b], (int)lo4[2][b],
                                (int)hi4[1][b], (int)lo4[1][b], (int)hi4[0][b], (int)lo4[0][b]));
                        }
                    }
                }

                int g0 = cc.rf.port_grp_head[p], g1 = cc.rf.port_grp_head[p + 1];
                for (int gi = g0; gi < g1; gi++) {
                    const auto& gp = cc.rf.port_grps[gi];
                    uint32_t n_taps = gp.tap_end - gp.tap_beg;
                    if (n_taps == 1) {
                        const auto& tp = cc.rf.grp_taps[gp.tap_beg];
                        int b_off = tp.bit;
                        uint64_t out4[4];
                        for (int w = 0; w < 4; w++) {
                            const uint32_t* rp = rp4[w];
                            uint64_t acc = 0;
                            if (W <= 16) {
                                const uint16_t* s16 = (const uint16_t*)(rf32_base + w * chunk_u32);
                                for (int s = 0; s < 64; s++) acc |= (uint64_t)((s16[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> b_off) & 1u) << s;
                            } else if (stride_w == 1) {
                                const uint32_t* s32 = rf32_base + w * chunk_u32;
                                for (int s = 0; s < 64; s++) acc |= (uint64_t)((s32[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> b_off) & 1u) << s;
                            } else {
                                const uint64_t* s64 = (const uint64_t*)(rf32_base + w * chunk_u32);
                                for (int s = 0; s < 64; s++) acc |= ((s64[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> b_off) & 1ULL) << s;
                            }
                            out4[w] = acc;
                        }
                        _mm256_store_si256(&sig[tp.sig_slot], _mm256_set_epi64x((long long)out4[3], (long long)out4[2], (long long)out4[1], (long long)out4[0]));
                    } else if (use_gather) {
                        int max_b = 0;
                        for (uint32_t ti = gp.tap_beg; ti < gp.tap_end; ti++) {
                            int lb = cc.rf.grp_taps[ti].bit & 31;
                            if (lb > max_b) max_b = lb;
                        }
                        for (int w = 0; w < 4; w++) {
                            const uint32_t* s32 = rf32_base + w * chunk_u32;
                            gather_grp_w32(s32, (const uint16_t*)s32, rp4[w], sh_p, gp.base, gp.mask, gp.half, max_b, lo4[w], hi4[w]);
                        }
                        for (uint32_t ti = gp.tap_beg; ti < gp.tap_end; ti++) {
                            const auto& tp = cc.rf.grp_taps[ti];
                            int lb = tp.bit & 31;
                            _mm256_store_si256(&sig[tp.sig_slot], _mm256_set_epi32(
                                (int)hi4[3][lb], (int)lo4[3][lb], (int)hi4[2][lb], (int)lo4[2][lb],
                                (int)hi4[1][lb], (int)lo4[1][lb], (int)hi4[0][lb], (int)lo4[0][lb]));
                        }
                    } else {
                        for (int w = 0; w < 4; w++) {
                            const uint32_t* rp = rp4[w];
                            if (W <= 16) {
                                const uint16_t* s16 = (const uint16_t*)(rf32_base + w * chunk_u32);
                                for (int s = 0; s < 64; s++) gwords[s] = s16[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s];
                            } else if (stride_w == 1) {
                                const uint32_t* s32 = rf32_base + w * chunk_u32;
                                for (int s = 0; s < 64; s++) gwords[s] = s32[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s];
                            } else {
                                const uint64_t* s64 = (const uint64_t*)(rf32_base + w * chunk_u32);
                                const int sh32 = gp.half * 32;
                                for (int s = 0; s < 64; s++) gwords[s] = (uint32_t)(s64[((int)gp.base | ((int)((rp[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> sh32);
                            }
                            __m256i words[8];
                            for (int g = 0; g < 8; g++) words[g] = _mm256_load_si256((const __m256i*)&gwords[g * 8]);
                            for (uint32_t ti = gp.tap_beg; ti < gp.tap_end; ti++) {
                                const auto& tp = cc.rf.grp_taps[ti];
                                const int sh = 31 - (tp.bit & 31);
                                uint64_t out64 = 0;
                                for (int g = 0; g < 8; g++) {
                                    uint32_t m8 = (uint32_t)_mm256_movemask_ps(_mm256_castsi256_ps(_mm256_slli_epi32(words[g], sh)));
                                    out64 |= ((uint64_t)m8) << (g * 8);
                                }
                                ((uint64_t*)&sig[tp.sig_slot])[w] = out64;
                            }
                        }
                    }
                }
            }
        }
        return;
    }

    // !write_active fallback (same 1-chunk path as before, safe when write_ok=false!)
    uint32_t* rf32 = rf32_base;
    uint16_t* rf16 = (uint16_t*)rf32;
    uint32_t* rf_hi = rf32 + N * 64;
    for (int w = 0; w < 4; w++) {
        if (W <= 16) {
            for (int r = 0; r < N; r += 4) {
                memset(tin, 0, sizeof(tin));
                for (int j = 0; j < 4; j++) {
                    const int* row_ffs = &ff_flat[(r + j) * W];
                    for (int b = 0; b < W; b++) tin[j * 16 + b] = ((const uint64_t*)&ff_cur[row_ffs[b]])[w];
                }
                transpose_64x64_split(tin, lo_a, hi_a);
                uint16_t* d0 = rf16 + (r + 0) * 64; uint16_t* d1 = rf16 + (r + 1) * 64;
                uint16_t* d2 = rf16 + (r + 2) * 64; uint16_t* d3 = rf16 + (r + 3) * 64;
                for (int s = 0; s < 64; s++) {
                    uint32_t v0 = lo_a[s], v1 = hi_a[s];
                    d0[s] = (uint16_t)v0; d1[s] = (uint16_t)(v0 >> 16); d2[s] = (uint16_t)v1; d3[s] = (uint16_t)(v1 >> 16);
                }
            }
        } else if (W <= 32) {
            for (int r = 0; r < N; r += 2) {
                if (W < 32) memset(tin, 0, sizeof(tin));
                for (int j = 0; j < 2; j++) {
                    const int* row_ffs = &ff_flat[(r + j) * W];
                    for (int b = 0; b < W; b++) tin[j * 32 + b] = ((const uint64_t*)&ff_cur[row_ffs[b]])[w];
                }
                transpose_64x64_split(tin, rf32 + r * 64, rf32 + (r + 1) * 64);
            }
        } else {
            for (int r = 0; r < N; r++) {
                if (W < 64) memset(tin, 0, sizeof(tin));
                const int* row_ffs = &ff_flat[r * W];
                for (int b = 0; b < W; b++) tin[b] = ((const uint64_t*)&ff_cur[row_ffs[b]])[w];
                transpose_64x64_split(tin, rf32 + r * 64, rf_hi + r * 64);
            }
        }
        uint32_t rp4_w[64];
        for (int p0 = 0; p0 < P; p0 += 4) {
            memset(tin, 0, 32 * sizeof(uint64_t));
            int np = std::min(4, P - p0);
            for (int k = 0; k < np; k++) {
                const auto& sels = cc.rf.ports[p0 + k].sels;
                for (int d = 0; d < D; d++) {
                    const __m256i* ptr = sels[d].is_ff ? &ff_cur[sels[d].buf_idx] : &sig[sels[d].buf_idx];
                    tin[k * 8 + d] = ((const uint64_t*)ptr)[w];
                }
            }
            transpose_32rows_u64(tin, rp4_w, false);
            for (int k = 0; k < np; k++) {
                int p = p0 + k;
                const auto& pr = cc.rf.ports[p];
                const int sh_p = k * 8;
                if (pr.has_full) {
                    if (W <= 16) {
                        for (int s = 0; s < 64; s++) tin[s] = rf16[(int)((rp4_w[s] >> sh_p) & 0xFFu) * 64 + s];
                        transpose_64x16(tin, tout);
                    } else if (stride_w == 1) {
                        for (int s = 0; s < 64; s++) tin[s] = rf32[(int)((rp4_w[s] >> sh_p) & 0xFFu) * 64 + s];
                        transpose_64x32(tin, tout);
                    } else {
                        for (int s = 0; s < 64; s++) {
                            int off = (int)((rp4_w[s] >> sh_p) & 0xFFu) * 64 + s;
                            tin[s] = (uint64_t)rf32[off] | ((uint64_t)rf_hi[off] << 32);
                        }
                        transpose_64x64(tin, tout);
                    }
                    for (int b = 0; b < W; b++) {
                        int slot = pr.full_sig_slot[b];
                        if (slot >= 0) ((uint64_t*)&sig[slot])[w] = tout[b];
                    }
                }
                for (int gi = cc.rf.port_grp_head[p]; gi < cc.rf.port_grp_head[p + 1]; gi++) {
                    const auto& gp = cc.rf.port_grps[gi];
                    for (uint32_t ti = gp.tap_beg; ti < gp.tap_end; ti++) {
                        const auto& tp = cc.rf.grp_taps[ti];
                        uint64_t acc = 0;
                        if (W <= 16) {
                            for (int s = 0; s < 64; s++) acc |= (uint64_t)((rf16[((int)gp.base | ((int)((rp4_w[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> tp.bit) & 1u) << s;
                        } else if (stride_w == 1) {
                            for (int s = 0; s < 64; s++) acc |= (uint64_t)((rf32[((int)gp.base | ((int)((rp4_w[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> tp.bit) & 1u) << s;
                        } else {
                            int hb = tp.bit & 31; const uint32_t* sp = gp.half ? rf_hi : rf32;
                            for (int s = 0; s < 64; s++) acc |= (uint64_t)((sp[((int)gp.base | ((int)((rp4_w[s] >> sh_p) & 0xFFu) & (int)gp.mask)) * 64 + s] >> hb) & 1u) << s;
                        }
                        ((uint64_t*)&sig[tp.sig_slot])[w] = acc;
                    }
                }
            }
        }
    }
}

static void eval_rf_writes_256(const CompiledCircuit& cc, const __m256i* sig, const __m256i* ff_cur,
                               uint32_t* rf32_base, uint64_t* rf_dirty) {
    const int N = cc.rf.N, W = cc.rf.W, D = cc.rf.D, stride_w = cc.rf.stride_w;
    const int Pw = (int)cc.rf.wports.size();
    const size_t chunk_u32 = (size_t)N * 64 * stride_w;
    alignas(32) uint64_t tin[64], wdata_arr[64][64];
    alignas(32) uint32_t wp4[64];
    uint8_t waddr_arr[64][64];
    uint64_t we_bits[64];

    auto get_word64 = [&](RFSelSource src, uint8_t inv, int w) -> uint64_t {
        const __m256i* ptr = src.is_ff ? &ff_cur[src.buf_idx] : &sig[src.buf_idx];
        uint64_t v = ((const uint64_t*)ptr)[w];
        return inv ? ~v : v;
    };

    for (int w = 0; w < 4; w++) {
        uint32_t* rf32 = rf32_base + w * chunk_u32;
        uint16_t* rf16 = (uint16_t*)rf32;
        uint64_t* rf64 = (uint64_t*)rf32;

        for (int p0 = 0; p0 < Pw; p0 += 4) {
            memset(tin, 0, 32 * sizeof(uint64_t));
            int np = std::min(4, Pw - p0);
            for (int k = 0; k < np; k++) {
                const auto& wp = cc.rf.wports[p0 + k];
                we_bits[p0 + k] = get_word64(wp.we_src, wp.we_inv, w);
                for (int d = 0; d < D; d++) tin[k * 8 + d] = get_word64(wp.addr_src[d], wp.addr_inv[d], w);
            }
            transpose_32rows_u64(tin, wp4, false);
            for (int s = 0; s < 64; s++) {
                uint32_t v = wp4[s];
                for (int k = 0; k < np; k++) {
                    uint8_t code = (uint8_t)(v >> (k * 8));
                    const auto& wp = cc.rf.wports[p0 + k];
                    waddr_arr[p0 + k][s] = wp.identity_map ? code : wp.code_to_row[code];
                }
            }
        }
        for (int p = 0; p < Pw; p++) {
            if (!we_bits[p]) continue;
            const auto& wp = cc.rf.wports[p];
            if (W <= 32) {
                if (W < 32) memset(tin, 0, 32 * sizeof(uint64_t));
                for (int b = 0; b < W; b++) tin[b] = get_word64(wp.data_src[b], wp.data_inv[b], w);
                uint32_t wd32[64];
                transpose_32rows_u64(tin, wd32, false);
                for (int s = 0; s < 64; s++) wdata_arr[p][s] = wd32[s];
            } else {
                if (W < 64) memset(tin, 0, sizeof(tin));
                for (int b = 0; b < W; b++) tin[b] = get_word64(wp.data_src[b], wp.data_inv[b], w);
                transpose_64x64(tin, wdata_arr[p]);
            }
        }
        uint64_t wd[4] = {0, 0, 0, 0};
        if (W <= 16) {
            for (int p = Pw - 1; p >= 0; p--) {
                uint64_t m = we_bits[p];
                while (m) {
                    int s = __builtin_ctzll(m); m &= m - 1;
                    uint8_t row = waddr_arr[p][s];
                    rf16[(int)row * 64 + s] = (uint16_t)wdata_arr[p][s];
                    wd[row >> 6] |= (1ULL << (row & 63));
                }
            }
        } else if (stride_w == 1) {
            for (int p = Pw - 1; p >= 0; p--) {
                uint64_t m = we_bits[p];
                while (m) {
                    int s = __builtin_ctzll(m); m &= m - 1;
                    uint8_t row = waddr_arr[p][s];
                    rf32[(int)row * 64 + s] = (uint32_t)wdata_arr[p][s];
                    wd[row >> 6] |= (1ULL << (row & 63));
                }
            }
        } else {
            for (int p = Pw - 1; p >= 0; p--) {
                uint64_t m = we_bits[p];
                while (m) {
                    int s = __builtin_ctzll(m); m &= m - 1;
                    uint8_t row = waddr_arr[p][s];
                    rf64[(int)row * 64 + s] = wdata_arr[p][s];
                    wd[row >> 6] |= (1ULL << (row & 63));
                }
            }
        }
        for (int k = 0; k < 4; k++) {
            rf_dirty[0 * 16 + w * 4 + k] |= wd[k];
            rf_dirty[1 * 16 + w * 4 + k] |= wd[k];
        }
    }
}

static void simulate_scalar_chunk(const CompiledCircuit& cc, const Circuit& c,
                                  int m_begin, int m_end, std::vector<uint64_t>& digests) {
    const int n_pi = cc.num_pi;
    const int n_ff = cc.num_ff;
    const int ff_slot0 = 2 + n_pi + cc.num_rf_outs;
    const int ff_slot1 = ff_slot0 + n_ff;
    const int O = c.O;
    const int T = c.T;
    const int cnt = m_end - m_begin;
    const uint64_t valid_mask = (cnt == 64) ? ~0ULL : ((1ULL << cnt) - 1ULL);

    std::vector<uint64_t> sig_buf(std::max(2, cc.num_sig_buf_slots), 0ULL);
    sig_buf[0] = 0ULL;
    sig_buf[1] = ~0ULL;
    std::vector<uint64_t> ff_cur_buf(n_ff, 0ULL);
    std::vector<uint64_t> ff_next_buf(n_ff, 0ULL);
    std::vector<uint64_t> rf_words(cc.rf.active ? (size_t)cnt * cc.rf.N : 0, 0ULL);
    uint64_t* sig = sig_buf.data();
    uint64_t* ff_cur = n_ff ? ff_cur_buf.data() : nullptr;
    uint64_t* ff_next = n_ff ? ff_next_buf.data() : nullptr;

    auto read_slot = [&](int s) -> uint64_t {
        if (s >= ff_slot0 && s < ff_slot1) return ff_cur[s - ff_slot0];
        return sig[(s >= ff_slot1) ? (s - n_ff) : s];
    };

    std::vector<uint64_t> rng(cnt);
    for (int k = 0; k < cnt; k++) rng[k] = mix64(c.seed ^ (uint64_t)(m_begin + k));
    std::vector<uint64_t> rvals(cnt);
    std::vector<uint64_t> h(cnt, 0ULL);

    const ExecGate* __restrict gates = cc.gates.data();
    const int ng = (int)cc.gates.size();

    for (int t = 0; t < T; t++) {
        for (int k = 0; k < cnt; k++) rvals[k] = splitmix64_next(&rng[k]);
        for (int i = 0; i < n_pi; i++) {
            int bit = cc.pi_orig_idx[i];
            uint64_t v = 0;
            if (bit < 64) {
                for (int k = 0; k < cnt; k++) v |= ((rvals[k] >> bit) & 1ULL) << k;
            }
            sig[2 + i] = v;
        }

        if (cc.rf.active) eval_rf_reads_scalar(cc, sig, ff_cur, rf_words.data(), cnt);

        for (const auto& df : cc.direct_ffs) {
            uint64_t v = read_slot(df.src_slot);
            ff_next[df.ff_idx] = df.inv ? ~v : v;
        }

        uint64_t tmp_val = 0;
        for (int g = 0; g < ng; g++) {
            const ExecGate& eg = gates[g];
            uint64_t a = (eg.s0 == -2) ? tmp_val : read_slot(eg.s0);
            uint64_t b = (eg.s1 == -2) ? tmp_val : ((eg.s1 >= 0) ? read_slot(eg.s1) : 0);
            uint64_t res = 0, res2 = 0;
            switch (eg.op) {
                case OP_AND: res = a & b; break;
                case OP_OR:  res = a | b; break;
                case OP_XOR: res = a ^ b; break;
                case OP_ANDN: res = (~a) & b; break;
                case OP_MUX_NN: res = (a & read_slot(eg.s2)) | ((~a) & b); break;
                case OP_MUX_NI: res = (a & ~read_slot(eg.s2)) | ((~a) & b); break;
                case OP_HA: res = a ^ b; res2 = a & b; break;
                case OP_FA: { uint64_t c_in = read_slot(eg.s2); uint64_t x1 = a ^ b; res = x1 ^ c_in; res2 = (a & b) | (x1 & c_in); break; }
                default: {
                    int code = eg.op - OP_3_BASE;
                    int opA = code / 5, opB = code % 5;
                    uint64_t t = (opA==0)?(a&b):((opA==1)?(a|b):((opA==2)?(a^b):((~a)&b)));
                    uint64_t c2 = read_slot(eg.s2);
                    if (opB == 0) res = t & c2;
                    else if (opB == 1) res = t | c2;
                    else if (opB == 2) res = t ^ c2;
                    else if (opB == 3) res = (~t) & c2;
                    else res = (~c2) & t;
                    break;
                }
            }
            for (int p = cc.gate_ff_head[g]; p < cc.gate_ff_head[g + 1]; p++) {
                const GateFFTarget& tgt = cc.gate_ff_target[p];
                uint64_t v = tgt.is_dst2 ? res2 : res;
                ff_next[tgt.ff_idx] = tgt.inv ? ~v : v;
            }
            if (eg.dst == -2) tmp_val = res;
            else if (eg.dst >= 0) sig[eg.dst - n_ff] = res;
            if (eg.dst2 >= 0) sig[eg.dst2 - n_ff] = res2;
        }

        if (cc.rf.write_active) eval_rf_writes_scalar(cc, sig, ff_cur, rf_words.data(), cnt);

        uint64_t base_idx = (uint64_t)t * (uint64_t)O;
        for (int j = 0; j < O; j++) {
            uint64_t ov = cc.out_is_ff[j] ? ff_cur[cc.out_buf_idx[j]] : sig[cc.out_buf_idx[j]];
            if (cc.out_inv[j]) ov = ~ov;
            ov &= valid_mask;
            if (ov) {
                uint64_t key = mix64(base_idx + (uint64_t)j);
                while (ov) {
                    h[__builtin_ctzll(ov)] ^= key;
                    ov &= ov - 1;
                }
            }
        }

        std::swap(ff_cur, ff_next);
    }

    for (int k = 0; k < cnt; k++) digests[m_begin + k] = h[k];
}



static void simulate_avx2_pair_or_single(const CompiledCircuit& cc, const SegmentedJit& jit, const Circuit& c,
                                         int m_begin, int n_blk_pair, std::vector<uint64_t>& digests) {
    // n_blk_pair == 1 (256 stimuli) or 2 (512 stimuli interleaved per segment!)
    const int n_pi = cc.num_pi;
    const int n_ff = cc.num_ff;
    const int O = c.O;
    const int T = c.T;
    const __m256i ones = _mm256_set1_epi64x(-1LL);

    struct State {
        __m256i* sig;
        __m256i* ff_cur;
        __m256i* ff_next;
        uint32_t* rf32;
        std::vector<uint8_t> raddr_ps;
        uint64_t rf_dirty[2][4][4];
        alignas(32) uint64_t rng[256];
        alignas(32) uint64_t h[256];
    };
    State st[2];
    for (int b = 0; b < n_blk_pair; b++) {
        st[b].sig = (__m256i*)_mm_malloc((size_t)std::max(2, cc.num_sig_buf_slots) * sizeof(__m256i), 32);
        st[b].ff_cur = n_ff ? (__m256i*)_mm_malloc((size_t)n_ff * sizeof(__m256i), 32) : nullptr;
        st[b].ff_next = n_ff ? (__m256i*)_mm_malloc((size_t)n_ff * sizeof(__m256i), 32) : nullptr;
        size_t rf32_mult = cc.rf.write_active ? 4 : 1;
        size_t rf32_elems = ((size_t)64 * cc.rf.N * cc.rf.stride_w * rf32_mult + 16);
        st[b].rf32 = cc.rf.active ? (uint32_t*)_mm_malloc(rf32_elems * sizeof(uint32_t), 32) : nullptr;
        if (st[b].rf32 && cc.rf.write_active) memset(st[b].rf32, 0, rf32_elems * sizeof(uint32_t));
        if (cc.rf.active) st[b].raddr_ps.resize(cc.rf.ports.size() * 64);
        memset(st[b].rf_dirty, 0, sizeof(st[b].rf_dirty));
        st[b].sig[0] = _mm256_setzero_si256();
        st[b].sig[1] = ones;
        if (n_ff > 0) { memset(st[b].ff_cur, 0, (size_t)n_ff * sizeof(__m256i)); memset(st[b].ff_next, 0, (size_t)n_ff * sizeof(__m256i)); }
        for (int k = 0; k < 256; k++) st[b].rng[k] = mix64(c.seed ^ (uint64_t)(m_begin + b * 256 + k));
        memset(st[b].h, 0, sizeof(st[b].h));
    }

    alignas(32) uint64_t rvals[256];
    alignas(32) uint64_t trans[4][64];
    alignas(32) uint64_t out_lanes[4][64];
    alignas(32) uint64_t tbl[8][256];

    const uint8_t* __restrict out_inv = cc.out_inv.data();
    const uint8_t* __restrict out_is_ff = cc.out_is_ff.data();
    const int* __restrict out_buf_idx = cc.out_buf_idx.data();
    uint64_t out_inv_mask = 0;
    if (O <= 64) {
        for (int j = 0; j < O; j++) if (out_inv[j]) out_inv_mask |= (1ULL << j);
    }

    const int n_segs = (int)jit.segs.size();
    for (int t = 0; t < T; t++) {
        for (int b = 0; b < n_blk_pair; b++) {
            for (int k = 0; k < 256; k++) rvals[k] = splitmix64_next(&st[b].rng[k]);
            for (int w = 0; w < 4; w++) transpose_64x64(&rvals[w * 64], trans[w]);
            for (int i = 0; i < n_pi; i++) {
                int bit = cc.pi_orig_idx[i];
                if (bit < 64) st[b].sig[2 + i] = _mm256_set_epi64x(trans[3][bit], trans[2][bit], trans[1][bit], trans[0][bit]);
                else st[b].sig[2 + i] = _mm256_setzero_si256();
            }
        }
        if (cc.rf.active) {
            for (int b = 0; b < n_blk_pair; b++) eval_rf_reads_256(cc, st[b].sig, st[b].ff_cur, st[b].rf32, st[b].raddr_ps.data(), &st[b].rf_dirty[0][0][0], t & 1);
        }
        for (int si = 0; si < n_segs; si++) {
            auto fn = jit.segs[si].fn;
            for (int b = 0; b < n_blk_pair; b++) {
                fn(st[b].sig, st[b].ff_cur, st[b].ff_next);
            }
        }
        if (cc.rf.write_active) {
            for (int b = 0; b < n_blk_pair; b++) eval_rf_writes_256(cc, st[b].sig, st[b].ff_cur, st[b].rf32, &st[b].rf_dirty[0][0][0]);
        }

        uint64_t base_idx = (uint64_t)t * (uint64_t)O;
        if (O == 64) {
            uint64_t keys[64];
            for (int j = 0; j < 64; j++) keys[j] = mix64(base_idx + (uint64_t)j);
            for (int b = 0; b < 8; b++) {
                tbl[b][0] = 0;
                for (int m = 1; m < 256; m++) tbl[b][m] = tbl[b][m & (m - 1)] ^ keys[8 * b + __builtin_ctz(m)];
            }
            for (int blk = 0; blk < n_blk_pair; blk++) {
                const __m256i* out_bases[2] = {st[blk].sig, st[blk].ff_cur};
                alignas(32) uint64_t out_in[4][64];
                for (int j = 0; j < 64; j++) {
                    alignas(32) uint64_t v[4];
                    _mm256_store_si256((__m256i*)v, out_bases[out_is_ff[j]][out_buf_idx[j]]);
                    out_in[0][j] = v[0]; out_in[1][j] = v[1]; out_in[2][j] = v[2]; out_in[3][j] = v[3];
                }
                for (int w = 0; w < 4; w++) transpose_64x64(out_in[w], out_lanes[w]);
                for (int w = 0; w < 4; w++) {
                    for (int k = 0; k < 64; k++) {
                        uint64_t mask = out_lanes[w][k] ^ out_inv_mask;
                        st[blk].h[w * 64 + k] ^= tbl[0][mask & 255] ^ tbl[1][(mask >> 8) & 255] ^
                                                  tbl[2][(mask >> 16) & 255] ^ tbl[3][(mask >> 24) & 255] ^
                                                  tbl[4][(mask >> 32) & 255] ^ tbl[5][(mask >> 40) & 255] ^
                                                  tbl[6][(mask >> 48) & 255] ^ tbl[7][(mask >> 56) & 255];
                    }
                }
            }
        } else {
            for (int blk = 0; blk < n_blk_pair; blk++) {
                const __m256i* out_bases[2] = {st[blk].sig, st[blk].ff_cur};
                for (int j = 0; j < O; j++) {
                    alignas(32) uint64_t v[4];
                    __m256i val = out_bases[out_is_ff[j]][out_buf_idx[j]];
                    if (out_inv[j]) val = _mm256_xor_si256(val, ones);
                    _mm256_store_si256((__m256i*)v, val);
                    uint64_t key = mix64(base_idx + (uint64_t)j);
                    for (int w = 0; w < 4; w++) {
                        uint64_t m = v[w];
                        while (m) { st[blk].h[w * 64 + __builtin_ctzll(m)] ^= key; m &= m - 1; }
                    }
                }
            }
        }
        for (int b = 0; b < n_blk_pair; b++) std::swap(st[b].ff_cur, st[b].ff_next);
    }

    for (int b = 0; b < n_blk_pair; b++) {
        for (int k = 0; k < 256; k++) digests[m_begin + b * 256 + k] = st[b].h[k];
        _mm_free(st[b].sig);
        if (st[b].ff_cur) _mm_free(st[b].ff_cur);
        if (st[b].ff_next) _mm_free(st[b].ff_next);
        if (st[b].rf32) _mm_free(st[b].rf32);
    }
}

} // namespace

std::vector<uint64_t> simulate(const Circuit& c) {
    std::vector<uint64_t> digests(c.M, 0ULL);
    int max_th = std::min(16, std::max(1, omp_get_max_threads()));
    if (true) {
        static int warmed = 0;
        if (max_th > warmed) {
            warmed = max_th;
            #pragma omp parallel num_threads(max_th) if(max_th > 1)
            { volatile int tid = omp_get_thread_num(); (void)tid; }
        }
    }
    if (c.M <= 0 || c.T <= 0 || c.O <= 0) return digests;

    CompiledCircuit cc = compile_circuit(c);

    if (c.M < 256 || (int64_t)cc.gates.size() * c.M * c.T < 2000000LL) {
        for (int m = 0; m < c.M; m += 64) {
            int end = std::min(c.M, m + 64);
            simulate_scalar_chunk(cc, c, m, end, digests);
        }
        return digests;
    }

    SegmentedJit jit;
    jit.build(cc);

    int n_blocks = c.M / 256;
    int ng_live = (int)cc.gates.size();
    int sim_threads = (cc.rf.active || ng_live < 350000 || cc.num_sig_buf_slots < 16000)
                          ? max_th
                          : std::min(8, max_th);
    sim_threads = std::max(1, std::min(sim_threads, n_blocks));

    #pragma omp parallel num_threads(sim_threads) if(sim_threads > 1)
    {
        #pragma omp for schedule(dynamic, 1)
        for (int b = 0; b < n_blocks; b++) {
            simulate_avx2_pair_or_single(cc, jit, c, b * 256, 1, digests);
        }
    }

    int rem_start = n_blocks * 256;
    for (int m = rem_start; m < c.M; m += 64) {
        int end = std::min(c.M, m + 64);
        simulate_scalar_chunk(cc, c, m, end, digests);
    }

    return digests;
}
