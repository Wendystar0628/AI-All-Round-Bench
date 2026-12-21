#include "engine.hpp"
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <limits>
#include <vector>

// ============================================================================
// V24 (Overlord): Space-Time Equilibrium + Exact Per-Enemy Unpinning
//   + Tie-Safe Reactive Defense + Adjacent-Monster Breakthrough Guard
//   + Anti-Trickle Double-Snipe Guard (has_me_fleet)
//   + Synchronized Unpinning Forks + Flank-Shift Stalemate Breaker
//   + 5-Style Turn-1 Nash Matrix (Econ / Safe-Backyard / Fast / Vulture / Full)
//   + Priority-Ordered Adaptive 3-Style 15-Turn Search
//   + Balanced Atomic 2-Ply Adaptive Counter-Response Verification (Top-3)
//   + Exact Turn-200 Terminal Endgame Solver (+ Safe-Neutral Fortress)
// ============================================================================

namespace {

constexpr int MAXN = 24;
constexpr int MAXH = 20;
constexpr int RING = 32;
constexpr int MASK = 31;

struct MapInfo {
    int N = 0;
    int max_turns = 200;
    int8_t growth[MAXN]{};
    int8_t dist[MAXN][MAXN]{};
    int8_t nbrs[MAXN][MAXN]{};
    bool initialized = false;

    void init(const State& s) {
        N = (int)s.nodes.size();
        max_turns = s.max_turns;
        for (int i = 0; i < N; ++i) {
            growth[i] = (int8_t)s.nodes[i].growth;
            for (int j = 0; j < N; ++j) {
                dist[i][j] = (int8_t)s.dist[i][j];
                nbrs[i][j] = (int8_t)j;
            }
            std::sort(nbrs[i], nbrs[i] + N, [&](int8_t a, int8_t b) {
                if (dist[i][a] != dist[i][b]) return dist[i][a] < dist[i][b];
                return a < b;
            });
        }
        initialized = true;
    }
};

static MapInfo G;

struct MemState {
    int hammer_hub = -1;
    int stage_hub = -1;
    int stage_target = -1;
    uint32_t opening_plan_mask = 0;
};

static int g_last_turn = 0;
static MemState g_mem;

static inline void resolve_arrival(int& own, int& tr, int f1, int f2) {
    int sums[3] = {0, 0, 0};
    bool part[3] = {false, false, false};
    sums[own] = tr; part[own] = true;
    if (f1 > 0) { sums[1] += f1; part[1] = true; }
    if (f2 > 0) { sums[2] += f2; part[2] = true; }
    int bo = -1, bv = -1, sv = 0, cnt = 0;
    bool tie = false;
    for (int o = 0; o < 3; ++o) {
        if (!part[o]) continue;
        ++cnt;
        if (sums[o] > bv) { sv = bv; bv = sums[o]; bo = o; tie = false; }
        else if (sums[o] == bv) { sv = bv; tie = true; }
        else if (sums[o] > sv) sv = sums[o];
    }
    if (cnt == 1) { own = bo; tr = bv; }
    else if (tie) { tr = 0; }
    else { own = bo; tr = bv - sv; }
}

struct FastOrder {
    int8_t from, to;
    int16_t troops;
};

struct OrderList {
    FastOrder arr[64];
    int n = 0;
    inline void clear() { n = 0; }
    inline void add(int u, int v, int tr) {
        if (tr <= 0 || u == v) return;
        for (int i = 0; i < n; ++i) {
            if (arr[i].from == u && arr[i].to == v) { arr[i].troops = (int16_t)(arr[i].troops + tr); return; }
        }
        if (n < 64) arr[n++] = {(int8_t)u, (int8_t)v, (int16_t)tr};
    }
    bool same_as(const OrderList& o) const {
        if (n != o.n) return false;
        for (int i = 0; i < n; ++i) {
            bool found = false;
            for (int j = 0; j < o.n; ++j) {
                if (arr[i].from == o.arr[j].from && arr[i].to == o.arr[j].to && arr[i].troops == o.arr[j].troops) {
                    found = true; break;
                }
            }
            if (!found) return false;
        }
        return true;
    }
};

struct FastState {
    int16_t turn = 1;
    int16_t tick = 0;
    int8_t own[MAXN]{};
    int16_t tr[MAXN]{};
    int16_t fl[2][MAXN][RING]{};
    uint32_t fl_mask[2][RING]{};

    void from_state(const State& s) {
        turn = (int16_t)s.turn;
        tick = 0;
        std::memset(fl, 0, sizeof(fl));
        std::memset(fl_mask, 0, sizeof(fl_mask));
        for (int i = 0; i < G.N; ++i) {
            own[i] = (int8_t)s.nodes[i].owner;
            tr[i] = (int16_t)s.nodes[i].troops;
        }
        for (const auto& f : s.fleets) {
            if ((f.owner == 1 || f.owner == 2) && f.turns_left >= 1 && f.turns_left < RING) {
                int slot = (tick + f.turns_left) & MASK;
                fl[f.owner - 1][f.to][slot] += (int16_t)f.troops;
                fl_mask[f.owner - 1][slot] |= (1u << f.to);
            }
        }
    }

    inline void apply_orders(int player, const OrderList& ol) {
        int pi = player - 1;
        for (int i = 0; i < ol.n; ++i) {
            int u = ol.arr[i].from, v = ol.arr[i].to, k = ol.arr[i].troops;
            if (u < 0 || u >= G.N || v < 0 || v >= G.N || u == v || own[u] != player || k <= 0) continue;
            if (k > tr[u]) k = tr[u];
            if (k <= 0) continue;
            tr[u] -= (int16_t)k;
            int d = G.dist[u][v];
            if (d < RING) {
                int slot = (tick + d) & MASK;
                fl[pi][v][slot] += (int16_t)k;
                fl_mask[pi][slot] |= (1u << v);
            }
        }
    }

    inline void advance_turn(const OrderList& o1, const OrderList& o2) {
        apply_orders(1, o1);
        apply_orders(2, o2);
        for (int i = 0; i < G.N; ++i) {
            if (own[i] == 1 || own[i] == 2) tr[i] += G.growth[i];
        }
        tick = (int16_t)((tick + 1) & MASK);
        uint32_t m = fl_mask[0][tick] | fl_mask[1][tick];
        if (m) {
            fl_mask[0][tick] = 0;
            fl_mask[1][tick] = 0;
            while (m) {
                int p = __builtin_ctz(m); m &= m - 1;
                int f1 = fl[0][p][tick]; fl[0][p][tick] = 0;
                int f2 = fl[1][p][tick]; fl[1][p][tick] = 0;
                int o = own[p], t = tr[p];
                resolve_arrival(o, t, f1, f2);
                own[p] = (int8_t)o; tr[p] = (int16_t)t;
            }
        }
        ++turn;
    }

    void totals(int& tot1, int& tot2, int& g1, int& g2, bool& alive1, bool& alive2) const {
        tot1 = tot2 = g1 = g2 = 0;
        for (int i = 0; i < G.N; ++i) {
            if (own[i] == 1) { tot1 += tr[i]; g1 += G.growth[i]; }
            else if (own[i] == 2) { tot2 += tr[i]; g2 += G.growth[i]; }
        }
        for (int s = 0; s < RING; ++s) {
            uint32_t m0 = fl_mask[0][s];
            while (m0) { int p = __builtin_ctz(m0); m0 &= m0 - 1; tot1 += fl[0][p][s]; }
            uint32_t m1 = fl_mask[1][s];
            while (m1) { int p = __builtin_ctz(m1); m1 &= m1 - 1; tot2 += fl[1][p][s]; }
        }
        alive1 = (tot1 > 0);
        alive2 = (tot2 > 0);
    }
};

struct EconState {
    uint32_t owned_mask = 0;
    uint32_t claimed_mask = 0;
    int16_t tr[MAXN]{};
    int16_t fl[MAXN][RING]{};
    uint32_t fl_mask[RING]{};
    int16_t tick = 0;

    inline void send(int u, int v, int amt) {
        if (amt <= 0 || u == v || amt > tr[u]) return;
        tr[u] -= (int16_t)amt;
        int slot = (tick + G.dist[u][v]) & MASK;
        fl[v][slot] += (int16_t)amt;
        fl_mask[slot] |= (1u << v);
    }

    inline void advance_one() {
        for (int i = 0; i < G.N; ++i) if (owned_mask & (1u << i)) tr[i] += G.growth[i];
        tick = (int16_t)((tick + 1) & MASK);
        uint32_t m = fl_mask[tick];
        if (m) {
            fl_mask[tick] = 0;
            while (m) {
                int p = __builtin_ctz(m); m &= m - 1;
                int16_t f = fl[p][tick]; fl[p][tick] = 0;
                if (owned_mask & (1u << p)) tr[p] += f;
                else {
                    int16_t cur = tr[p];
                    if (f > cur) { owned_mask |= (1u << p); claimed_mask |= (1u << p); tr[p] = (int16_t)(f - cur); }
                    else if (f == cur) tr[p] = 0;
                    else tr[p] = (int16_t)(cur - f);
                }
            }
        }
    }
};

struct TinyFlow {
    static constexpr int MAXV = 32;
    int V = 0;
    int cap[MAXV][MAXV]{};
    int adj[MAXV][MAXV]{};
    int deg[MAXV]{};

    void init(int n) { V = n; for (int i = 0; i < V; ++i) { deg[i] = 0; for (int j = 0; j < V; ++j) cap[i][j] = 0; } }
    void add_edge(int u, int v, int c) {
        if (c <= 0) return;
        if (cap[u][v] == 0 && cap[v][u] == 0) { adj[u][deg[u]++] = v; adj[v][deg[v]++] = u; }
        cap[u][v] += c;
    }
    int max_flow(int S, int T) {
        int flow = 0, par[MAXV], q[MAXV];
        while (true) {
            for (int i = 0; i < V; ++i) par[i] = -1;
            par[S] = S; int qh = 0, qt = 0; q[qt++] = S;
            while (qh < qt && par[T] == -1) {
                int u = q[qh++];
                for (int i = 0; i < deg[u]; ++i) { int v = adj[u][i]; if (par[v] == -1 && cap[u][v] > 0) { par[v] = u; q[qt++] = v; } }
            }
            if (par[T] == -1) break;
            int push = 1000000000;
            for (int v = T; v != S; v = par[v]) push = std::min(push, cap[par[v]][v]);
            for (int v = T; v != S; v = par[v]) { cap[par[v]][v] -= push; cap[v][par[v]] += push; }
            flow += push;
        }
        return flow;
    }
};

struct Policy {
    bool fortress = false;        // Lock down fronts + extra super-hub cover, zero optional attacks
    bool breakthrough = false;    // Aggressive unpinning forks + single-target strikes
    bool superhub_mass = false;   // Concentrate spare mass onto 1 front hammer hub
    bool flank_shift = false;     // Shift hammer hub to 2nd-best front hub (breaks mirror stalemates!)
    bool econ_first = false;      // Prioritize neutral expansion, hold optional enemy attacks
    bool siege_stream = false;    // Relentless v9-style single-target streaming punisher (for opp model & blitz!)
    bool pure_eg_fortress = false;// Pure endgame defense (0 attacks, 0 neutral burns!)
    bool eg_safe_neu_fort = false;// Endgame fortress + strictly safe profitable neutrals only!
    bool eg_blitz_all = false;    // Aggressive endgame all-out blitz
    int ban_attack_node = -1;     // Ban attacking specific enemy node
    int force_blitz_node = -1;    // Endgame targeted blitz on specific enemy node
};

struct FastV18 {
    const FastState& fs;
    int N, turn, rem_turns;
    int me, opp;
    const Policy& pol;
    MemState& mem;

    int8_t own[MAXN];
    int16_t troops[MAXN];
    int in_fl[MAXN][3][MAXH + 1];
    int add_me[MAXN][MAXH + 1];
    int max_t[MAXN];
    int tl_own[MAXN][MAXH + 1];
    int tl_tr[MAXN][MAXH + 1];
    int end_own[MAXN];
    int first_me_cap[MAXN];
    int first_en_any[MAXN];
    int first_lost[MAXN];
    bool has_en_fleet[MAXN];
    bool has_me_fleet[MAXN];

    int avail[MAXN];
    int def_reserved[MAXN];
    int garrison_reserved[MAXN];
    double gar_en[MAXN][MAXN];
    int en_avail[MAXN];
    int front_def[MAXN];
    int superhub_def[MAXN];
    int superhub_floor[MAXN];
    double en_free_frac[MAXN];
    bool hold_for_expand[MAXN];
    bool doomed_node[MAXN];
    int fork_plan_launchpad = -1;

    int my_g = 0, en_g = 0, en_cnt = 0, my_cnt = 0;
    long long my_tot = 0, en_tot = 0;
    long long my_proj = 0, en_proj = 0;
    bool behind = false, desperate = false, endgame = false;

    OrderList orders;

    FastV18(const FastState& fstate, int perspective, const Policy& p, MemState& m)
        : fs(fstate), N(G.N), turn(fstate.turn), rem_turns(G.max_turns - fstate.turn),
          me(perspective), opp(3 - perspective), pol(p), mem(m) {
        std::memset(in_fl, 0, sizeof(in_fl));
        std::memset(add_me, 0, sizeof(add_me));
        std::memset(max_t, 0, sizeof(max_t));
        std::memset(avail, 0, sizeof(avail));
        std::memset(def_reserved, 0, sizeof(def_reserved));
        std::memset(garrison_reserved, 0, sizeof(garrison_reserved));
        std::memset(gar_en, 0, sizeof(gar_en));
        std::memset(en_avail, 0, sizeof(en_avail));
        std::memset(front_def, 0, sizeof(front_def));
        std::memset(superhub_def, 0, sizeof(superhub_def));
        std::memset(superhub_floor, 0, sizeof(superhub_floor));
        std::memset(has_en_fleet, 0, sizeof(has_en_fleet));
        std::memset(has_me_fleet, 0, sizeof(has_me_fleet));
        std::memset(hold_for_expand, 0, sizeof(hold_for_expand));
        std::memset(doomed_node, 0, sizeof(doomed_node));

        for (int i = 0; i < N; ++i) {
            int o = fs.own[i];
            own[i] = (o == 0) ? 0 : ((o == me) ? 1 : 2);
            troops[i] = fs.tr[i];
            en_free_frac[i] = 1.0;
        }
        int mi = me - 1, oi = opp - 1;
        for (int k = 1; k <= MAXH; ++k) {
            int slot = (fs.tick + k) & MASK;
            uint32_t m1 = fs.fl_mask[mi][slot];
            while (m1) {
                int v = __builtin_ctz(m1); m1 &= m1 - 1;
                int amt = fs.fl[mi][v][slot];
                if (amt > 0) { in_fl[v][1][k] += amt; if (k > max_t[v]) max_t[v] = k; has_me_fleet[v] = true; my_tot += amt; }
            }
            uint32_t m2 = fs.fl_mask[oi][slot];
            while (m2) {
                int v = __builtin_ctz(m2); m2 &= m2 - 1;
                int amt = fs.fl[oi][v][slot];
                if (amt > 0) { in_fl[v][2][k] += amt; if (k > max_t[v]) max_t[v] = k; has_en_fleet[v] = true; en_tot += amt; }
            }
        }
        for (int k = MAXH + 1; k < RING; ++k) {
            int slot = (fs.tick + k) & MASK;
            uint32_t m1 = fs.fl_mask[mi][slot];
            while (m1) { int v = __builtin_ctz(m1); m1 &= m1 - 1; my_tot += fs.fl[mi][v][slot]; }
            uint32_t m2 = fs.fl_mask[oi][slot];
            while (m2) { int v = __builtin_ctz(m2); m2 &= m2 - 1; en_tot += fs.fl[oi][v][slot]; }
        }
        init_timelines();
        compute_macro_stats();
    }

    bool stays_owner(int p, int init_tr, int who, int H, int min_surv = 0) const {
        int o = own[p], tr = init_tr, g = G.growth[p];
        for (int k = 1; k <= H; ++k) {
            if (o) tr += g;
            int f1 = in_fl[p][1][k] + add_me[p][k], f2 = in_fl[p][2][k];
            if (f1 || f2) resolve_arrival(o, tr, f1, f2);
            if (o != who) return false;
            if (min_surv > 0 && ((who == 1 && f2 > 0) || (who == 2 && f1 > 0)) && tr < min_surv) return false;
        }
        return true;
    }

    // FIX #1: min_survive parameter kills the 0-troop exact-tie defense bug (s101 node 7, s126 node 14/4)!
    int min_cap_until(int p, int arr_t, int H_end, const int* extra_add = nullptr, int min_survive = 0) const {
        int H = std::max(arr_t, H_end);
        auto ok = [&](int extra) {
            int o = own[p], tr = troops[p], g = G.growth[p];
            for (int k = 1; k <= H; ++k) {
                if (o) tr += g;
                int f1 = in_fl[p][1][k] + add_me[p][k] + (extra_add ? extra_add[k] : 0) + (k == arr_t ? extra : 0);
                int f2 = in_fl[p][2][k];
                if (f1 || f2) resolve_arrival(o, tr, f1, f2);
                if (k >= arr_t) {
                    if (o != 1) return false;
                    if (min_survive > 0 && k == arr_t && tr < min_survive) return false;
                }
            }
            return true;
        };
        if (ok(0)) return 0;
        int lo = 1, hi = std::max(8, (int)troops[p] + arr_t * G.growth[p] + 8 + min_survive);
        while (!ok(hi)) { hi *= 2; if (hi > 200000) return 1000000000; }
        while (lo < hi) { int m = lo + (hi - lo) / 2; if (ok(m)) hi = m; else lo = m + 1; }
        return lo;
    }

    inline int min_cap(int p, int arr_t) const { return min_cap_until(p, arr_t, max_t[p], nullptr, 0); }

    void init_timelines() {
        for (int i = 0; i < N; ++i) {
            int o = own[i], tr = troops[i], g = G.growth[i];
            tl_own[i][0] = o; tl_tr[i][0] = tr;
            first_me_cap[i] = (o == 1) ? 0 : -1;
            first_en_any[i] = -1;
            first_lost[i] = -1;
            bool ever_me = (o == 1);
            for (int k = 1; k <= MAXH; ++k) {
                if (o) tr += g;
                int f1 = in_fl[i][1][k], f2 = in_fl[i][2][k];
                if (f1 || f2) resolve_arrival(o, tr, f1, f2);
                tl_own[i][k] = o; tl_tr[i][k] = tr;
                if (o == 1 && first_me_cap[i] < 0) first_me_cap[i] = k;
                if (o == 2 && first_en_any[i] < 0) first_en_any[i] = k;
                if (ever_me && o == 2 && first_lost[i] < 0) first_lost[i] = k;
                if (o == 1) ever_me = true;
            }
            end_own[i] = tl_own[i][max_t[i]];

            int H = max_t[i];
            if (own[i] == 1) {
                if (H == 0) avail[i] = troops[i];
                else if (!stays_owner(i, troops[i], 1, H, 0)) avail[i] = 0;
                else {
                    // Keep >= 2 surviving troops when under incoming enemy attack (turn >= 18) so tiny 1-troop pings can't flip us!
                    int surv_req = (turn >= 18 && has_en_fleet[i] && stays_owner(i, troops[i], 1, H, 2)) ? 2 : 0;
                    int lo = 0, hi = troops[i];
                    while (lo < hi) { int m = lo + (hi - lo + 1) / 2; if (stays_owner(i, troops[i] - m, 1, H, surv_req)) lo = m; else hi = m - 1; }
                    avail[i] = lo;
                }
            } else if (own[i] == 2) {
                if (H == 0) en_avail[i] = troops[i];
                else if (!stays_owner(i, troops[i], 2, H, 0)) en_avail[i] = 0;
                else {
                    int lo = 0, hi = troops[i];
                    while (lo < hi) { int m = lo + (hi - lo + 1) / 2; if (stays_owner(i, troops[i] - m, 2, H, 0)) lo = m; else hi = m - 1; }
                    en_avail[i] = lo;
                }
            }
        }
        for (int e = 0; e < N; ++e) {
            if (own[e] != 2 || en_avail[e] <= 0) { en_free_frac[e] = 0.0; continue; }
            int min_en_help = 99;
            for (int ni = 1; ni < N; ++ni) { int e2 = G.nbrs[e][ni]; if (own[e2] == 2) { min_en_help = G.dist[e2][e]; break; } }
            int my_unreact = 0;
            for (int ni = 1; ni < N; ++ni) {
                int q = G.nbrs[e][ni], d = G.dist[q][e];
                if (d > std::min(min_en_help, 6)) break;
                if (own[q] == 1) my_unreact += avail[q];
            }
            int pinned = std::max(0, my_unreact - 2 * G.growth[e]);
            int free_tr = std::max(0, en_avail[e] - pinned / 2);
            en_free_frac[e] = (double)free_tr / std::max(1, en_avail[e]);
        }
    }

    void compute_macro_stats() {
        for (int i = 0; i < N; ++i) {
            if (end_own[i] == 1) my_g += G.growth[i];
            else if (end_own[i] == 2) en_g += G.growth[i];
            if (own[i] == 1) { my_tot += troops[i]; ++my_cnt; }
            else if (own[i] == 2) { en_tot += troops[i]; ++en_cnt; }
        }
        my_proj = my_tot + (long long)my_g * rem_turns;
        en_proj = en_tot + (long long)en_g * rem_turns;
        behind = (my_proj <= en_proj) || (my_g < en_g);
        desperate = (my_g < en_g && my_proj < en_proj - 35) || (my_proj < en_proj && rem_turns < 45);
        endgame = (rem_turns <= 22);
    }

    int kept_troops(int q) const {
        int sent = 0;
        for (int i = 0; i < orders.n; ++i) if (orders.arr[i].from == q) sent += orders.arr[i].troops;
        return troops[q] - sent;
    }

    void issue_raw(int u, int v, int tr) {
        if (tr <= 0 || u == v) return;
        int d = G.dist[u][v];
        if (d <= MAXH) add_me[v][d] += tr;
        orders.add(u, v, tr);
    }

    void issue(int u, int v, int tr) {
        if (tr <= 0 || u == v) return;
        tr = std::min(tr, avail[u]);
        if (tr <= 0) return;
        avail[u] -= tr;
        issue_raw(u, v, tr);
    }

    void issue_with_garrison(int u, int v, int tr, uint32_t unpin_mask) {
        if (tr <= 0 || u == v) return;
        int total_can = avail[u] + garrison_reserved[u];
        tr = std::min(tr, total_can);
        if (tr <= 0) return;
        int from_av = std::min(tr, avail[u]);
        avail[u] -= from_av;
        int from_gar = tr - from_av;
        if (from_gar > 0) {
            garrison_reserved[u] -= from_gar;
            double s_u = 0.0;
            for (int e = 0; e < N; ++e) if (unpin_mask & (1u << e)) s_u += gar_en[u][e];
            if (s_u > 1e-6) {
                double ratio = std::min(1.0, (double)from_gar / s_u);
                for (int e = 0; e < N; ++e) if (unpin_mask & (1u << e)) gar_en[u][e] *= (1.0 - ratio);
            }
        }
        issue_raw(u, v, tr);
    }

    int en_strike_power(int v, int h) const {
        int pw = 0;
        for (int k = 1; k <= h && k <= MAXH; ++k) pw += in_fl[v][2][k];
        for (int ni = 1; ni < N; ++ni) {
            int e = G.nbrs[v][ni], d = G.dist[e][v];
            if (d > h) break;
            int w = h - d;
            if (own[e] == 2) {
                pw += en_avail[e];
                if (w >= 1) pw += in_fl[e][2][1] + G.growth[e];
            } else if (w >= 1 && tl_own[e][1] == 2) {
                pw += tl_tr[e][1];
            }
        }
        return pw;
    }

    int en_unreactable_snipe_threat(int v, int arr_t, int min_my_cap) const {
        int threat = 0;
        for (int e = 0; e < N; ++e) {
            if (e == v) continue;
            int de = G.dist[e][v];
            if (de > arr_t + 1) continue;
            int t_ready = -1, base_tr = 0;
            if (own[e] == 2) { t_ready = 0; base_tr = en_avail[e]; }
            else if (end_own[e] == 2 && first_en_any[e] > 0) { t_ready = first_en_any[e]; base_tr = tl_tr[e][t_ready]; }
            if (t_ready < 0 || t_ready + de > arr_t + 1) continue;
            if (min_my_cap >= de) {
                int extra_wait = (arr_t + 1 - de) - t_ready;
                threat += base_tr + std::max(0, extra_wait) * G.growth[e];
                if (t_ready == 0) {
                    for (int k = 1; k <= std::min(extra_wait, MAXH); ++k) threat += in_fl[e][2][k];
                }
            }
        }
        return threat;
    }

    int min_en_eff_dist(int v, int arr_t) const {
        int md = 99;
        for (int e = 0; e < N; ++e) {
            if (e == v) continue;
            int de = G.dist[e][v];
            if (own[e] == 2) md = std::min(md, de);
            else if (end_own[e] == 2 && first_en_any[e] > 0 && first_en_any[e] + de <= arr_t + 2) md = std::min(md, de);
        }
        return md;
    }

    int unpinned_pool(int q, uint32_t target_mask, bool allow_trade) const {
        if (own[q] != 1) return 0;
        int base = avail[q];
        if (pol.fortress || pol.pure_eg_fortress) return base;
        if (!target_mask || garrison_reserved[q] <= 0) return base;
        double sum_u = 0.0, adj_other = 0.0;
        for (int e = 0; e < N; ++e) {
            if (target_mask & (1u << e)) sum_u += gar_en[q][e];
            else if (own[e] == 2 && G.dist[e][q] <= 4) adj_other += gar_en[q][e];
        }
        int unlock = std::min(garrison_reserved[q], (int)std::floor(sum_u));
        if (pol.breakthrough || pol.siege_stream) {
            // Never strip garrison guarding against an adjacent (d<=4) unattacked monster!
            int safe_extra_pool = std::max(0, garrison_reserved[q] - (int)std::ceil(adj_other));
            unlock = std::min(garrison_reserved[q], std::max(unlock, (safe_extra_pool * 45) / 100));
        }
        if (!allow_trade && !pol.breakthrough && !pol.siege_stream && unlock > 0) {
            int race_guard = 0;
            for (int e = 0; e < N; ++e) {
                if (!(target_mask & (1u << e)) || own[e] != 2) continue;
                int d = G.dist[e][q];
                if (d > 6 || G.growth[e] >= G.growth[q]) continue;
                int h_help = def_reserved[q] + (garrison_reserved[q] - unlock) + d * G.growth[q];
                for (int ni = 1; ni < N; ++ni) {
                    int r = G.nbrs[q][ni]; if (G.dist[r][q] >= d) break;
                    if (own[r] == 1) h_help += kept_troops(r) + (d - G.dist[r][q]) * G.growth[r];
                }
                int gap = std::max(0, en_avail[e] - h_help);
                race_guard = std::max(race_guard, gap / 2);
            }
            unlock = std::max(0, unlock - race_guard);
        }
        return base + unlock;
    }

    // === STEP 1: TIE-SAFE MULTI-WAVE REACTIVE DEFENSE (min_survive=2 cushion!) ===
    void step_reactive_defense() {
        struct Def { int p, ft, prio; bool is_3way_neu; };
        Def defs[MAXN]; int ndefs = 0;
        for (int i = 0; i < N; ++i) {
            if (first_lost[i] >= 2 && turn + first_lost[i] - 1 < G.max_turns) {
                defs[ndefs++] = {i, first_lost[i], G.growth[i] * (G.max_turns - (turn + first_lost[i] - 1)), false};
            } else if (own[i] == 0 && has_me_fleet[i] && has_en_fleet[i] && end_own[i] == 2) {
                int k3 = -1;
                for (int k = 2; k <= max_t[i]; ++k) if (in_fl[i][1][k] > 0 && in_fl[i][2][k] > 0 && tl_own[i][k] == 2) { k3 = k; break; }
                if (k3 >= 2 && turn + k3 - 1 < G.max_turns) {
                    defs[ndefs++] = {i, k3, G.growth[i] * (G.max_turns - (turn + k3 - 1)) / 2, true};
                }
            }
        }
        std::sort(defs, defs + ndefs, [](const Def& a, const Def& b) { return a.prio > b.prio; });

        int fut_committed[MAXN]{};
        for (int di = 0; di < ndefs; ++di) {
            const auto& df = defs[di];
            int p = df.p, H = max_t[p];
            if (H < 2) continue;

            if (df.is_3way_neu) {
                if (pol.pure_eg_fortress) continue;
                int k3 = df.ft;
                int need = min_cap_until(p, k3, H, nullptr, 2);
                if (need <= 0 || need > 100000) need = min_cap_until(p, k3, H, nullptr, 0);
                if (need <= 0 || need > 100000) continue;
                int cap = 0;
                for (int ni = 1; ni < N; ++ni) { int q = G.nbrs[p][ni]; if (G.dist[q][p] > k3) break; if (own[q] == 1) cap += avail[q]; }
                int ra = G.max_turns - (turn + k3 - 1);
                if (cap >= need && need <= G.growth[p] * std::min(ra, 35) + troops[p]) {
                    int rem = need;
                    for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[p][ni], d = G.dist[q][p]; if (d >= k3) break; if (own[q] == 1 && avail[q] > 0) { int tk = std::min(avail[q], rem); avail[q] -= tk; def_reserved[q] += tk; add_me[p][k3] += tk; rem -= tk; } }
                    for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[p][ni], d = G.dist[q][p]; if (d > k3) break; if (d == k3 && own[q] == 1 && avail[q] > 0) { int sd = std::min(avail[q], rem); issue(q, p, sd); rem -= sd; } }
                    if (rem <= 0) { end_own[p] = 1; first_lost[p] = -1; }
                }
                continue;
            }

            auto try_def = [&](int H_try, int min_surv, bool commit) -> bool {
                int tmp_avail[MAXN], tmp_fut[MAXN];
                std::memcpy(tmp_avail, avail, sizeof(tmp_avail));
                std::memcpy(tmp_fut, fut_committed, sizeof(tmp_fut));
                int tmp_add[MAXH + 1]{};
                struct Act { int8_t q, k; int16_t amt; bool send_now; };
                Act plan[96]; int nplan = 0;
                bool ever_me = (own[p] == 1);

                for (int k = 1; k <= H_try; ++k) {
                    int co = own[p], ct = troops[p], g = G.growth[p];
                    bool cem = (co == 1);
                    for (int t = 1; t <= k; ++t) {
                        if (co) ct += g;
                        int f1 = in_fl[p][1][t] + add_me[p][t] + tmp_add[t], f2 = in_fl[p][2][t];
                        if (f1 || f2) resolve_arrival(co, ct, f1, f2);
                        if (co == 1) cem = true;
                    }
                    if (cem) ever_me = true;
                    if (!ever_me) continue;
                    // Trigger defense if lost OR (in mid/late game) left at 0-1 troops on an enemy arrival tick!
                    bool danger = (co != 1) || (turn >= 16 && min_surv > 0 && in_fl[p][2][k] > 0 && ct < min_surv);
                    if (!danger) continue;
                    if (k < 2) { if (co != 1) return false; else continue; }
                    if (turn + k - 1 >= G.max_turns) break;

                    int need_k = min_cap_until(p, k, k, tmp_add, min_surv);
                    if (need_k <= 0) continue;
                    if (need_k > 500000) return false;

                    int rem = need_k;
                    for (int ni = 1; ni < N && rem > 0; ++ni) {
                        int q = G.nbrs[p][ni], d = G.dist[q][p]; if (d >= k) break;
                        if (own[q] == 1 && tmp_avail[q] > 0) {
                            if (k - d >= 2 && troops[q] <= 4 && G.growth[q] <= 2) continue;
                            int tk = std::min(tmp_avail[q], rem);
                            tmp_avail[q] -= tk; tmp_add[k] += tk; if (nplan < 96) plan[nplan++] = {(int8_t)q, (int8_t)k, (int16_t)tk, false}; rem -= tk;
                        }
                    }
                    for (int ni = 1; ni < N && rem > 0; ++ni) {
                        int q = G.nbrs[p][ni], d = G.dist[q][p]; if (d > k) break;
                        if (d == k && own[q] == 1 && tmp_avail[q] > 0) {
                            int sd = std::min(tmp_avail[q], rem);
                            tmp_avail[q] -= sd; tmp_add[k] += sd; if (nplan < 96) plan[nplan++] = {(int8_t)q, (int8_t)k, (int16_t)sd, true}; rem -= sd;
                        }
                    }
                    for (int ni = 1; ni < N && rem > 0; ++ni) {
                        int q = G.nbrs[p][ni], d = G.dist[q][p]; if (d >= k) break;
                        if (own[q] == 1 && tmp_avail[q] > 0) {
                            int tk = std::min(tmp_avail[q], rem);
                            tmp_avail[q] -= tk; tmp_add[k] += tk; if (nplan < 96) plan[nplan++] = {(int8_t)q, (int8_t)k, (int16_t)tk, false}; rem -= tk;
                        }
                    }
                    for (int ni = 1; ni < N && rem > 0; ++ni) {
                        int q = G.nbrs[p][ni], d = G.dist[q][p]; if (d >= k) break;
                        if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1)) {
                            int wt = k - d;
                            int q_fc = (wt * G.growth[q] * 90) / 100;
                            for (int fk = 1; fk <= wt && fk <= MAXH; ++fk) q_fc += (in_fl[q][1][fk] * 90) / 100;
                            int ff = std::max(0, q_fc - tmp_fut[q]);
                            if (ff > 0) { int tk = std::min(ff, rem); tmp_fut[q] += tk; tmp_add[k] += tk; rem -= tk; }
                        }
                    }
                    if (rem > 0) return false;
                }
                if (commit) {
                    std::memcpy(fut_committed, tmp_fut, sizeof(fut_committed));
                    for (int pi = 0; pi < nplan; ++pi) {
                        const auto& act = plan[pi];
                        if (act.send_now) issue(act.q, p, act.amt);
                        else { int tk = std::min(avail[act.q], (int)act.amt); avail[act.q] -= tk; def_reserved[act.q] += tk; add_me[p][act.k] += tk; }
                    }
                    if (H_try == H) { end_own[p] = 1; first_lost[p] = -1; }
                }
                return true;
            };

            // Try tie-safe min_surv=2 first; gracefully fall back to exact min_surv=0 if tight!
            if (try_def(H, 2, true)) continue;
            if (try_def(H, 0, true)) continue;
            bool saved_p = false;
            if (H > df.ft && df.ft >= 2 && G.growth[p] >= 3) {
                for (int ht = H - 1; ht >= df.ft; --ht) {
                    if (try_def(ht, 2, true) || try_def(ht, 0, true)) { saved_p = true; break; }
                }
            }
            if (!saved_p && own[p] == 1 && first_lost[p] > 0) doomed_node[p] = true;
        }

        if (!pol.pure_eg_fortress) {
            for (int p = 0; p < N; ++p) {
                if (!doomed_node[p] || own[p] != 1 || first_lost[p] != 1) continue;
                int tr = kept_troops(p);
                if (tr <= 3) continue;
                int best_e = -1; double best_sc = 0.0;
                for (int ni = 1; ni < N; ++ni) {
                    int e = G.nbrs[p][ni], d = G.dist[p][e];
                    if (d > 5 || turn + d - 1 >= G.max_turns) break;
                    if (own[e] != 2 || end_own[e] == 1 || G.growth[e] < G.growth[p]) continue;
                    int bn = min_cap(e, d);
                    if (bn <= 0 || bn > tr) continue;
                    int er = 0;
                    for (int e2 = 0; e2 < N; ++e2) if (e2 != e && own[e2] == 2 && G.dist[e2][e] < d) er += en_avail[e2];
                    if (er == 0) { double sc = (double)G.growth[e] / (d + 1.0); if (sc > best_sc) { best_sc = sc; best_e = e; } }
                }
                if (best_e >= 0) issue_raw(p, best_e, tr);
            }
        }
    }

    // === STEP 2: FRONT GARRISON + EXACT PER-ENEMY ATTRIBUTION + STREAMING CUSHION + SUPER-HUB ===
    void step_front_garrison_and_superhub() {
        if (rem_turns <= 3) return;
        int edist_tmp[MAXN];
        for (int i = 0; i < N; ++i) {
            int md = 99;
            for (int e = 0; e < N; ++e) if (own[e] == 2) md = std::min(md, (int)G.dist[i][e]);
            edist_tmp[i] = md;
        }

        std::pair<int, int> front_order[MAXN]; int nf = 0;
        int h_lim = pol.fortress ? 7 : 6;
        for (int p = 0; p < N; ++p) {
            if (own[p] != 1 || (max_t[p] > 0 && end_own[p] != 1)) continue;
            int pw = en_strike_power(p, h_lim);
            if (pw > 0) front_order[nf++] = {pw * (G.growth[p] + 1), p};
        }
        std::sort(front_order, front_order + nf, [](auto& a, auto& b) { return a.first > b.first; });

        int h_max = std::min(h_lim, rem_turns - 1);
        for (int fi = 0; fi < nf; ++fi) {
            int p = front_order[fi].second;
            int max_need = 0, best_h = 0, direct_need = 0;
            int min_help_d = 99;
            for (int ni = 1; ni < N; ++ni) {
                int q = G.nbrs[p][ni];
                if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1)) { min_help_d = G.dist[q][p]; break; }
            }

            // Detect active multi-wave enemy siege stream on p -> add +5 local cushion!
            int en_waves = 0;
            for (int k = 1; k <= 6 && k <= MAXH; ++k) if (in_fl[p][2][k] > 0) ++en_waves;
            int stream_pad = (en_waves >= 2) ? 5 : 0;

            for (int h = 2; h <= h_max; ++h) {
                int en_p = en_strike_power(p, h) + stream_pad;
                if (en_p <= stream_pad) continue;
                if (pol.fortress) en_p = (en_p * 112) / 100;
                int base_p = (kept_troops(p) - avail[p]) + h * G.growth[p];
                for (int k = 1; k <= h && k <= MAXH; ++k) base_p += in_fl[p][1][k] + add_me[p][k] - in_fl[p][2][k];

                int helper_fixed = 0;
                for (int ni = 1; ni < N; ++ni) {
                    int q = G.nbrs[p][ni], dq = G.dist[q][p];
                    if (dq >= h) break;
                    if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1)) {
                        int wt = h - dq;
                        int q_fix = (kept_troops(q) - avail[q]) + wt * G.growth[q];
                        for (int fk = 1; fk <= wt && fk <= MAXH; ++fk) q_fix += in_fl[q][1][fk] + add_me[q][fk];
                        helper_fixed += (q_fix * 88) / 100;
                    }
                }
                int need_h = en_p - (base_p + helper_fixed);
                if (need_h > max_need) { max_need = need_h; best_h = h; }
                if (h <= min_help_d + 1 && need_h > direct_need) direct_need = need_h;
            }

            if (max_need > 0) {
                double e_share[MAXN]{}, e_tot = 0.0;
                for (int ni = 1; ni < N; ++ni) {
                    int e = G.nbrs[p][ni], d = G.dist[e][p];
                    if (d > best_h) break;
                    int w = best_h - d, ep = 0;
                    if (own[e] == 2) ep = en_avail[e] + (w >= 1 ? in_fl[e][2][1] + G.growth[e] : 0);
                    else if (w >= 1 && tl_own[e][1] == 2) ep = tl_tr[e][1];
                    if (ep > 0) { e_share[e] = ep; e_tot += ep; }
                }
                auto lock_and_attr = [&](int q, int amt) {
                    if (amt <= 0) return;
                    avail[q] -= amt; garrison_reserved[q] += amt;
                    if (e_tot > 0.0) for (int e = 0; e < N; ++e) if (e_share[e] > 0.0) gar_en[q][e] += amt * (e_share[e] / e_tot);
                };

                int rem = max_need;
                if (direct_need > 0) { int tk = std::min(avail[p], direct_need); lock_and_attr(p, tk); rem -= tk; }
                if (rem > 0 && best_h >= 4) {
                    for (int ni = 1; ni < N && rem > 0; ++ni) {
                        int q = G.nbrs[p][ni], dq = G.dist[q][p];
                        if (dq > best_h - 2) break;
                        if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1) && avail[q] > 0 && edist_tmp[q] >= edist_tmp[p]) {
                            int htk = std::min(avail[q], rem); lock_and_attr(q, htk); rem -= htk;
                        }
                    }
                }
                if (rem > 0) { int tk = std::min(avail[p], rem); lock_and_attr(p, tk); rem -= tk; }
                if (rem > 0 && best_h >= 3) {
                    for (int ni = 1; ni < N && rem > 0; ++ni) {
                        int q = G.nbrs[p][ni], dq = G.dist[q][p];
                        if (dq >= best_h) break;
                        if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1) && avail[q] > 0) {
                            int htk = std::min(avail[q], rem); lock_and_attr(q, htk); rem -= htk;
                        }
                    }
                }
                front_def[p] = rem;
            }
        }

        if (turn >= 25 && rem_turns >= 12) {
            int sh_thresh = pol.fortress ? 55 : 75;
            for (int e = 0; e < N; ++e) {
                if (own[e] != 2 || en_avail[e] < sh_thresh) continue;
                int e_mass = en_avail[e];
                for (int k = 1; k <= 3 && k <= MAXH; ++k) e_mass += in_fl[e][2][k];
                if (e_mass < sh_thresh + 10) continue;
                for (int p = 0; p < N; ++p) {
                    if (own[p] != 1 || (max_t[p] > 0 && end_own[p] != 1)) continue;
                    int d = G.dist[e][p];
                    if (d < 7 || d > 13 || d >= rem_turns) continue;
                    int my_ball = kept_troops(p) + d * G.growth[p];
                    for (int k = 1; k <= d && k <= MAXH; ++k) my_ball += in_fl[p][1][k] + add_me[p][k] - in_fl[p][2][k];
                    for (int ni = 1; ni < N; ++ni) {
                        int q = G.nbrs[p][ni], dq = G.dist[q][p];
                        if (dq >= d) break;
                        if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1)) {
                            int q_tot = kept_troops(q) + ((d - dq) * G.growth[q] * 85) / 100;
                            for (int fk = 1; fk <= d - dq && fk <= MAXH; ++fk) q_tot += in_fl[q][1][fk] + add_me[q][fk];
                            my_ball += q_tot;
                        }
                    }
                    int need_sh = e_mass - (my_ball * (pol.fortress ? 88 : 92)) / 100;
                    if (need_sh > superhub_def[p]) superhub_def[p] = need_sh;
                    if (my_ball < (e_mass * (pol.fortress ? 122 : 115)) / 100) {
                        int fl = std::min(kept_troops(p), std::max(0, (e_mass * 110) / 100 - (my_ball - kept_troops(p))));
                        superhub_floor[p] = std::max(superhub_floor[p], fl);
                    }
                }
            }
        }
    }

    void step_complete_waves() {
        if (pol.pure_eg_fortress) return;
        for (int v = 0; v < N; ++v) {
            if (end_own[v] == 1 || !has_me_fleet[v]) continue;
            int wave_k = -1, wave_tr = 0;
            for (int k = MAXH; k >= 2; --k) if (in_fl[v][1][k] > 0) { wave_k = k; wave_tr = in_fl[v][1][k]; break; }
            if (wave_k < 2 || turn + wave_k - 1 >= G.max_turns) continue;
            int need = min_cap(v, wave_k);
            if (need <= 0 || need > 100000) continue;

            if (own[v] == 0) {
                if (first_en_any[v] > 0 && first_en_any[v] <= wave_k) continue;
                int min_my_any = 99;
                for (int ni = 1; ni < N; ++ni) { int q = G.nbrs[v][ni]; if (own[q] == 1) { min_my_any = G.dist[q][v]; break; } }
                int snipe_th = en_unreactable_snipe_threat(v, wave_k, min_my_any);
                if (snipe_th >= G.growth[v] + 2 && snipe_th > (wave_tr >= 15 ? 24 : 12)) continue;
                int cap_tot = 0;
                for (int ni = 1; ni < N; ++ni) { int q = G.nbrs[v][ni], d = G.dist[q][v]; if (d > wave_k) break; if (own[q] == 1) cap_tot += avail[q] + ((wave_k - d) * G.growth[q] * 6) / 10; }
                if (cap_tot < need) continue;
                int rem = need;
                for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[v][ni], d = G.dist[q][v]; if (d >= wave_k) break; if (own[q] == 1 && avail[q] > 0) { int tk = std::min(avail[q], rem); avail[q] -= tk; def_reserved[q] += tk; add_me[v][wave_k] += tk; rem -= tk; } }
                for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[v][ni], d = G.dist[q][v]; if (d > wave_k) break; if (d == wave_k && own[q] == 1 && avail[q] > 0) { int sd = std::min(avail[q], rem); issue(q, v, sd); rem -= sd; } }
                if (rem <= 0 && !has_en_fleet[v]) { end_own[v] = 1; if (first_me_cap[v] < 0) first_me_cap[v] = wave_k; }
            } else if (own[v] == 2 && wave_tr >= 6 && !pol.fortress && v != pol.ban_attack_node) {
                int er = 0;
                for (int ej = 1; ej < N; ++ej) {
                    int e = G.nbrs[v][ej], de = G.dist[e][v]; if (de >= wave_k) break;
                    int wt = wave_k - de;
                    if (own[e] == 2) { int e_in = 0; for (int k = 1; k <= std::min(wt, MAXH); ++k) e_in += in_fl[e][2][k]; er += (int)(en_avail[e] * en_free_frac[e]) + e_in + (wt * G.growth[e] * 75) / 100; }
                }
                double rf = desperate ? 0.52 : (behind ? 0.65 : 0.78);
                int want = need + (er > 0 ? std::min(er, (int)(er * rf * 0.8 + 2)) : 0);
                int cap_tot = 0;
                for (int ni = 1; ni < N; ++ni) { int q = G.nbrs[v][ni], d = G.dist[q][v]; if (d > wave_k) break; if (own[q] == 1) cap_tot += avail[q] + ((wave_k - d) * G.growth[q]) / 2; }
                if (cap_tot < need + (int)(er * rf * 0.7)) continue;
                int rem = std::min(want, cap_tot);
                for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[v][ni], d = G.dist[q][v]; if (d >= wave_k) break; if (own[q] == 1 && avail[q] > 0) { int tk = std::min(avail[q], rem); avail[q] -= tk; def_reserved[q] += tk; add_me[v][wave_k] += tk; rem -= tk; } }
                for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[v][ni], d = G.dist[q][v]; if (d > wave_k) break; if (d == wave_k && own[q] == 1 && avail[q] > 0) { int sd = std::min(avail[q], rem); issue(q, v, sd); rem -= sd; } }
            }
        }
    }

    void step_snipes_and_intercepts() {
        if (pol.pure_eg_fortress) return;
        struct Sn { int u, arr_t; double sc; };
        Sn cands[MAXN * 2]; int nc = 0;
        for (int u = 0; u < N; ++u) {
            if (own[u] != 0 || max_t[u] == 0 || end_own[u] != 2 || first_en_any[u] < 1 || has_me_fleet[u]) continue;
            int cap_t = first_en_any[u], min_d = 99, min_en_def = 99;
            for (int ni = 1; ni < N; ++ni) {
                int q = G.nbrs[u][ni];
                if (min_d == 99 && own[q] == 1 && (avail[q] > 0 || G.growth[q] > 0)) min_d = G.dist[q][u];
                if (min_en_def == 99 && own[q] == 2) min_en_def = G.dist[q][u];
                if (min_d < 99 && min_en_def < 99) break;
            }
            if (min_d > MAXH) continue;
            int arr_sn = std::max(cap_t + 1, min_d);
            // Allow delayed snipes (up to cap_t + 3) on expensive exposed enemy captures when enemy is over-extended!
            int max_delay = (turn <= 8 && troops[u] >= 25 && G.growth[u] >= 3) ? 3 : 2;
            if (arr_sn <= cap_t + max_delay && arr_sn <= MAXH && turn + arr_sn - 1 < G.max_turns) {
                int need = min_cap_until(u, arr_sn, max_t[u], nullptr, 2);
                if (need <= 0 || need > 100000) need = min_cap(u, arr_sn);
                if (need > 0 && need < 100000) {
                    int en_react = 0, my_near = 0;
                    for (int ni = 1; ni < N; ++ni) {
                        int q = G.nbrs[u][ni], d = G.dist[q][u]; if (d > arr_sn) break;
                        if (own[q] == 2 && d < arr_sn) en_react += (int)(en_avail[q] * en_free_frac[q]) + (arr_sn - d) * G.growth[q];
                        if (own[q] == 1) my_near += avail[q] + ((arr_sn - d) * G.growth[q]) / 2;
                    }
                    bool unreact = (arr_sn <= min_en_def);
                    if (my_near >= need && (unreact || en_react <= my_near * 1.25 || arr_sn < 4)) {
                        int ra = G.max_turns - (turn + arr_sn - 1);
                        cands[nc++] = {u, arr_sn, (unreact ? 2.4 : 1.0) * (2.0 * G.growth[u] * std::min(ra, 55) + troops[u] * 0.55) / (need + 3.0)};
                    }
                }
            }
            if (cap_t >= min_d && cap_t >= 2 && cap_t <= MAXH && turn + cap_t - 1 < G.max_turns &&
                cap_t <= min_en_def && cap_t + 1 > min_en_def && in_fl[u][2][cap_t] > troops[u]) {
                int need3 = min_cap_until(u, cap_t, max_t[u], nullptr, 2);
                if (need3 <= 0 || need3 > 100000) need3 = min_cap(u, cap_t);
                if (need3 > 0 && need3 < 100000) {
                    int my_near = 0;
                    for (int ni = 1; ni < N; ++ni) { int q = G.nbrs[u][ni], d = G.dist[q][u]; if (d > cap_t) break; if (own[q] == 1) my_near += avail[q] + ((cap_t - d) * G.growth[q]) / 2; }
                    if (my_near >= need3) {
                        int ra = G.max_turns - (turn + cap_t - 1);
                        cands[nc++] = {u, cap_t, 2.6 * (2.0 * G.growth[u] * std::min(ra, 55)) / (need3 + 3.0)};
                    }
                }
            }
        }
        std::sort(cands, cands + nc, [](const Sn& a, const Sn& b) { return a.sc > b.sc; });
        bool done_u[MAXN]{};
        for (int ci = 0; ci < nc; ++ci) {
            int u = cands[ci].u, arr_t = cands[ci].arr_t;
            if (done_u[u]) continue;
            int need = min_cap_until(u, arr_t, max_t[u], nullptr, 2);
            if (need <= 0 || need > 100000) need = min_cap(u, arr_t);
            if (need <= 0) continue;
            int tot = 0;
            for (int ni = 1; ni < N; ++ni) { int q = G.nbrs[u][ni]; if (G.dist[q][u] > arr_t) break; if (own[q] == 1) tot += avail[q] + ((arr_t - G.dist[q][u]) * G.growth[q]) / 2; }
            if (tot < need) { need = min_cap(u, arr_t); if (tot < need) continue; }
            int rem = need;
            for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[u][ni], d = G.dist[q][u]; if (d >= arr_t) break; if (own[q] == 1 && avail[q] > 0) { int tk = std::min(avail[q], rem); avail[q] -= tk; def_reserved[q] += tk; add_me[u][arr_t] += tk; rem -= tk; } }
            for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[u][ni], d = G.dist[q][u]; if (d > arr_t) break; if (d == arr_t && own[q] == 1 && avail[q] > 0) { int sd = std::min(avail[q], rem); issue(q, u, sd); rem -= sd; } }
            done_u[u] = true;
        }
    }

    // FIX #3: Synchronized Unpinning 2-Target & 3-Target Forks!
    void step_unpinning_forks() {
        if (pol.fortress || pol.pure_eg_fortress || pol.econ_first || pol.superhub_mass) return;
        if (turn < 18 || rem_turns <= 4) return;
        bool allow_trade = behind || desperate || endgame || pol.breakthrough || pol.siege_stream;

        struct EInfo { int v, h, bn, er; };
        EInfo ec[MAXN]; int nec = 0;
        for (int v = 0; v < N; ++v) {
            if (own[v] != 2 || end_own[v] == 1 || v == pol.ban_attack_node) continue;
            uint32_t vm = (1u << v);
            for (int h = 2; h <= 9; ++h) {
                if (turn + h - 1 >= G.max_turns) break;
                int sa = 0;
                for (int ni = 1; ni < N; ++ni) { int q = G.nbrs[v][ni]; if (G.dist[q][v] > h) break; if (own[q] == 1) sa += unpinned_pool(q, vm, allow_trade); }
                int bn = min_cap(v, h);
                if (bn <= 0 || bn > 100000 || sa < bn + 2) continue;
                int er = 0;
                for (int ni = 1; ni < N; ++ni) { int e = G.nbrs[v][ni]; if (G.dist[e][v] >= h) break; if (own[e] == 2) er += (int)(en_avail[e] * en_free_frac[e]) + ((h - G.dist[e][v]) * G.growth[e] * 6) / 10; }
                if (er > 4) { ec[nec++] = {v, h, bn, er}; break; }
            }
        }
        if (nec < 2) return;

        int best_i = -1, best_j = -1, best_na = 0, best_nb = 0;
        double best_sc = 0.0;
        int best_plan_lp = -1; double best_plan_sc = 0.0;

        for (int i = 0; i < nec; ++i) {
            for (int j = i + 1; j < nec; ++j) {
                const auto& A = ec[i]; const auto& B = ec[j];
                uint32_t smask = (1u << A.v) | (1u << B.v);
                int only_A = 0, only_B = 0, shared = 0;
                bool mut = (G.dist[A.v][B.v] < B.h || G.dist[B.v][A.v] < A.h);
                for (int e = 0; e < N; ++e) {
                    if (e == A.v || e == B.v || own[e] != 2) continue;
                    bool ca = (G.dist[e][A.v] < A.h), cb = (G.dist[e][B.v] < B.h);
                    if (ca && cb) {
                        int wt = std::max(A.h - G.dist[e][A.v], B.h - G.dist[e][B.v]);
                        int c = (int)(en_avail[e] * en_free_frac[e]) + (wt * G.growth[e] * 6) / 10;
                        shared += c; if (c >= 6) mut = true;
                    } else if (ca) only_A += (int)(en_avail[e] * en_free_frac[e]) + ((A.h - G.dist[e][A.v]) * G.growth[e] * 6) / 10;
                    else if (cb) only_B += (int)(en_avail[e] * en_free_frac[e]) + ((B.h - G.dist[e][B.v]) * G.growth[e] * 6) / 10;
                }
                if (!mut) continue;
                double sc_f = (desperate || pol.breakthrough) ? 0.65 : (behind ? 0.85 : 0.94);
                int s_tot = (int)(shared * sc_f) + 6;
                int na = A.bn + (int)(only_A * sc_f) + s_tot / 2 + 3;
                int nb = B.bn + (int)(only_B * sc_f) + (s_tot - s_tot / 2) + 3;

                int oa = 0, ob = 0, ab = 0, best_ab_q = -1, best_ab_d = 99;
                for (int q = 0; q < N; ++q) {
                    if (own[q] != 1) continue;
                    int p = unpinned_pool(q, smask, allow_trade);
                    if (p <= 0) continue;
                    bool ra = (G.dist[q][A.v] <= A.h), rb = (G.dist[q][B.v] <= B.h);
                    if (ra && rb) { ab += p; int ds = G.dist[q][A.v] + G.dist[q][B.v]; if (ds < best_ab_d) { best_ab_d = ds; best_ab_q = q; } }
                    else if (ra) oa += p;
                    else if (rb) ob += p;
                }
                int deficit = std::max(0, na - oa) + std::max(0, nb - ob) - ab;
                int ra_t = G.max_turns - (turn + std::max(A.h, B.h) - 1);
                if (ra_t <= 2) continue;
                double g_gain = (only_A + only_B + shared == 0) ? (double)(G.growth[A.v] + G.growth[B.v]) : (double)std::min(G.growth[A.v], G.growth[B.v]);
                double sc = 2.0 * g_gain * std::min(ra_t, 50) / (na + nb + 10.0);
                if (deficit <= 0) { if (sc > best_sc) { best_sc = sc; best_i = i; best_j = j; best_na = na; best_nb = nb; } }
                else if (deficit <= std::max(40, (na + nb) / 2) && best_ab_q >= 0) {
                    double psc = sc / (1.0 + 0.03 * deficit);
                    if (psc > best_plan_sc) { best_plan_sc = psc; best_plan_lp = best_ab_q; }
                }
            }
        }

        double min_thresh = pol.breakthrough ? 0.24 : ((behind || endgame) ? 0.36 : 0.56);
        if (best_i >= 0 && best_sc > min_thresh) {
            const auto& A = ec[best_i]; const auto& B = ec[best_j];
            uint32_t smask = (1u << A.v) | (1u << B.v);
            int ra = best_na, rb = best_nb;
            int send_a[MAXN]{}, send_b[MAXN]{};
            int pool_rem[MAXN];
            for (int q = 0; q < N; ++q) pool_rem[q] = unpinned_pool(q, smask, allow_trade);
            for (int q = 0; q < N; ++q) {
                if (pool_rem[q] <= 0) continue;
                bool ca = (G.dist[q][A.v] <= A.h), cb = (G.dist[q][B.v] <= B.h);
                if (ca && !cb && ra > 0) { int k = std::min(pool_rem[q], ra); send_a[q] += k; pool_rem[q] -= k; ra -= k; }
                else if (cb && !ca && rb > 0) { int k = std::min(pool_rem[q], rb); send_b[q] += k; pool_rem[q] -= k; rb -= k; }
            }
            for (int q = 0; q < N; ++q) {
                if (pool_rem[q] <= 0) continue;
                bool ca = (G.dist[q][A.v] <= A.h), cb = (G.dist[q][B.v] <= B.h);
                if (!(ca && cb)) continue;
                int first = (G.dist[q][A.v] <= G.dist[q][B.v]) ? 0 : 1;
                for (int pass = 0; pass < 2; ++pass) {
                    int w = (pass == 0) ? first : (1 - first);
                    if (w == 0 && ra > 0 && pool_rem[q] > 0) { int k = std::min(pool_rem[q], ra); send_a[q] += k; pool_rem[q] -= k; ra -= k; }
                    else if (w == 1 && rb > 0 && pool_rem[q] > 0) { int k = std::min(pool_rem[q], rb); send_b[q] += k; pool_rem[q] -= k; rb -= k; }
                }
            }
            // Launch fork waves (synchronize closer feeders with farthest feeder when spread >= 2!)
            auto dispatch_leg = [&](int tgt, const int* s_arr) {
                int min_d = 99, max_d = 0;
                for (int q = 0; q < N; ++q) if (s_arr[q] > 0) { min_d = std::min(min_d, (int)G.dist[q][tgt]); max_d = std::max(max_d, (int)G.dist[q][tgt]); }
                bool sync = (!endgame && max_d - min_d >= 2 && max_d >= 5);
                for (int q = 0; q < N; ++q) {
                    if (s_arr[q] <= 0) continue;
                    if (sync && G.dist[q][tgt] < max_d) {
                        int tk = std::min(avail[q], s_arr[q]);
                        if (tk > 0) { avail[q] -= tk; def_reserved[q] += tk; add_me[tgt][max_d] += tk; }
                        // Any remaining garrison portion stays reserved naturally on q until step_complete_waves fires it!
                    } else {
                        issue_with_garrison(q, tgt, s_arr[q], smask);
                    }
                }
            };
            dispatch_leg(A.v, send_a);
            dispatch_leg(B.v, send_b);
            return;
        }

        if (nec >= 3 && (behind || pol.breakthrough || my_tot > en_tot * 1.05)) {
            int M = std::min(nec, 7);
            TinyFlow tf;
            int b3[3] = {-1, -1, -1}, b3n[3] = {0, 0, 0}; double b3_sc = 0.0;
            for (int i = 0; i < M; ++i)
            for (int j = i + 1; j < M; ++j)
            for (int k = j + 1; k < M; ++k) {
                const EInfo* T[3] = {&ec[i], &ec[j], &ec[k]};
                uint32_t smask = (1u << T[0]->v) | (1u << T[1]->v) | (1u << T[2]->v);
                int en_only[3] = {0, 0, 0}, en_shared = 0;
                for (int e = 0; e < N; ++e) {
                    if (own[e] != 2 || (smask & (1u << e))) continue;
                    int reach = 0, max_wt = 0;
                    for (int t = 0; t < 3; ++t) if (G.dist[e][T[t]->v] < T[t]->h) { reach |= (1 << t); max_wt = std::max(max_wt, T[t]->h - G.dist[e][T[t]->v]); }
                    if (!reach) continue;
                    int c = (int)(en_avail[e] * en_free_frac[e]) + (max_wt * G.growth[e] * 6) / 10;
                    if (__builtin_popcount(reach) == 1) en_only[__builtin_ctz(reach)] += c; else en_shared += c;
                }
                if (en_shared < 10) continue;
                double sc_f = (desperate || pol.breakthrough) ? 0.62 : 0.85;
                int need[3], tot_need = 0;
                for (int t = 0; t < 3; ++t) { need[t] = T[t]->bn + (int)(en_only[t] * sc_f) + (int)(en_shared * sc_f) / 3 + 4; tot_need += need[t]; }
                int fnodes[MAXN], fpool[MAXN], nf = 0;
                for (int q = 0; q < N; ++q) {
                    if (own[q] != 1) continue;
                    int p = unpinned_pool(q, smask, allow_trade);
                    if (p > 0 && (G.dist[q][T[0]->v] <= T[0]->h || G.dist[q][T[1]->v] <= T[1]->h || G.dist[q][T[2]->v] <= T[2]->h)) {
                        fnodes[nf] = q; fpool[nf] = p; ++nf;
                    }
                }
                if (nf == 0) continue;
                int S = 0, Tnk = 1 + nf + 3;
                tf.init(Tnk + 1);
                for (int a = 0; a < nf; ++a) {
                    tf.add_edge(S, 1 + a, fpool[a]);
                    for (int t = 0; t < 3; ++t) if (G.dist[fnodes[a]][T[t]->v] <= T[t]->h) tf.add_edge(1 + a, 1 + nf + t, fpool[a]);
                }
                for (int t = 0; t < 3; ++t) tf.add_edge(1 + nf + t, Tnk, need[t]);
                if (tf.max_flow(S, Tnk) == tot_need) {
                    int maxh = std::max({T[0]->h, T[1]->h, T[2]->h});
                    int ra_t = G.max_turns - (turn + maxh - 1);
                    if (ra_t <= 2) continue;
                    int min_g = std::min({G.growth[T[0]->v], G.growth[T[1]->v], G.growth[T[2]->v]});
                    double sc = 2.0 * min_g * std::min(ra_t, 50) / (tot_need + 12.0);
                    if (sc > b3_sc) { b3_sc = sc; b3[0] = i; b3[1] = j; b3[2] = k; b3n[0] = need[0]; b3n[1] = need[1]; b3n[2] = need[2]; }
                }
            }
            if (b3[0] >= 0 && b3_sc > min_thresh) {
                const EInfo* T[3] = {&ec[b3[0]], &ec[b3[1]], &ec[b3[2]]};
                uint32_t smask = (1u << T[0]->v) | (1u << T[1]->v) | (1u << T[2]->v);
                int fnodes[MAXN], fpool[MAXN], nf = 0;
                for (int q = 0; q < N; ++q) {
                    if (own[q] != 1) continue;
                    int p = unpinned_pool(q, smask, allow_trade);
                    if (p > 0 && (G.dist[q][T[0]->v] <= T[0]->h || G.dist[q][T[1]->v] <= T[1]->h || G.dist[q][T[2]->v] <= T[2]->h)) {
                        fnodes[nf] = q; fpool[nf] = p; ++nf;
                    }
                }
                int S = 0, Tnk = 1 + nf + 3;
                tf.init(Tnk + 1);
                for (int a = 0; a < nf; ++a) {
                    tf.add_edge(S, 1 + a, fpool[a]);
                    for (int t = 0; t < 3; ++t) if (G.dist[fnodes[a]][T[t]->v] <= T[t]->h) tf.add_edge(1 + a, 1 + nf + t, fpool[a]);
                }
                for (int t = 0; t < 3; ++t) tf.add_edge(1 + nf + t, Tnk, b3n[t]);
                tf.max_flow(S, Tnk);
                for (int a = 0; a < nf; ++a) for (int t = 0; t < 3; ++t) {
                    int sent = tf.cap[1 + nf + t][1 + a];
                    if (sent > 0) issue_with_garrison(fnodes[a], T[t]->v, sent, smask);
                }
                return;
            }
        }
        fork_plan_launchpad = best_plan_lp;
    }

    void step_combat_and_expansion() {
        if (pol.pure_eg_fortress) return;

        // Relentless v9-style streaming siege mode (used for R2 opponent model AND targeted breakthrough!)
        if (pol.siege_stream && turn >= 20 && rem_turns >= 4) {
            int best_v = -1; double best_sc = 0.0;
            for (int v = 0; v < N; ++v) {
                if (own[v] != 2 || end_own[v] == 1) continue;
                int md = 99, sum_my = 0;
                for (int ni = 1; ni < N; ++ni) {
                    int q = G.nbrs[v][ni], d = G.dist[q][v];
                    if (d > 6) break;
                    if (own[q] == 1) { md = std::min(md, d); sum_my += avail[q] + garrison_reserved[q] / 2; }
                }
                if (md > 5 || sum_my < troops[v] + md * G.growth[v] + 5) continue;
                double sc = (double)(G.growth[v] * 25.0) / (troops[v] + md * 4.0 + 5.0);
                if (has_me_fleet[v]) sc *= 1.8; // Stream follow-up waves onto same siege target!
                if (sc > best_sc) { best_sc = sc; best_v = v; }
            }
            if (best_v >= 0) {
                uint32_t vm = (1u << best_v);
                int want = min_cap(best_v, 4) + 15;
                int rem = want;
                for (int ni = 1; ni < N && rem > 0; ++ni) {
                    int q = G.nbrs[best_v][ni]; if (G.dist[q][best_v] > 6) break;
                    if (own[q] == 1) { int p = unpinned_pool(q, vm, true); if (p > 0) { int sd = std::min(p, rem); issue_with_garrison(q, best_v, sd, vm); rem -= sd; } }
                }
            }
        }

        if (pol.force_blitz_node >= 0 && own[pol.force_blitz_node] == 2 && rem_turns >= 3) {
            int v = pol.force_blitz_node;
            int min_d = 99;
            for (int ni = 1; ni < N; ++ni) { int q = G.nbrs[v][ni]; if (own[q] == 1 && (avail[q] + garrison_reserved[q]) > 0) { min_d = G.dist[q][v]; break; } }
            if (min_d < rem_turns) {
                int bn = min_cap(v, min_d);
                if (bn > 0 && bn < 100000) {
                    int er = 0;
                    for (int e = 0; e < N; ++e) if (e != v && own[e] == 2 && G.dist[e][v] < min_d) er += en_avail[e];
                    int need = bn + (er > 0 ? er / 2 + 4 : 2);
                    int rem = need;
                    for (int ni = 1; ni < N && rem > 0; ++ni) {
                        int q = G.nbrs[v][ni]; if (G.dist[q][v] > min_d + 2 || G.dist[q][v] >= rem_turns) break;
                        if (own[q] != 1) continue;
                        int can = avail[q] + garrison_reserved[q];
                        if (can > 0) { int sd = std::min(can, rem); issue_with_garrison(q, v, sd, (1u << v)); rem -= sd; }
                    }
                }
            }
        }

        if (turn <= 12 && rem_turns > 40) {
            bool any_fd = false;
            for (int i = 0; i < N; ++i) if (front_def[i] > 0) any_fd = true;
            if (!any_fd) {
                int max_md = (my_cnt <= 2) ? 10 : 7;
                int best_u = -1, best_rad = 0; double best_sc = 0.0;
                for (int u = 0; u < N; ++u) {
                    if (own[u] != 0 || end_own[u] != 0 || has_me_fleet[u]) continue;
                    int g = G.growth[u], c = troops[u] + 1;
                    bool in_plan = (mem.opening_plan_mask & (1u << u)) != 0;
                    if (!in_plan && (g < 3 || (double)(c - 1) / g > 12.0)) continue;
                    int md = 99, ed = 99;
                    for (int ni = 1; ni < N; ++ni) {
                        int q = G.nbrs[u][ni];
                        if (md == 99 && own[q] == 1) md = G.dist[q][u];
                        if (ed == 99 && (own[q] == 2 || end_own[q] == 2)) ed = G.dist[q][u];
                        if (md < 99 && ed < 99) break;
                    }
                    if (md >= ed || md > max_md) continue;
                    if (en_unreactable_snipe_threat(u, md + 2, md) >= g + 2) continue;
                    int rad = std::min(md + 2, ed - 1);
                    int cur_a = 0, near_g = 0;
                    for (int ni = 1; ni < N; ++ni) {
                        int q = G.nbrs[u][ni]; if (G.dist[q][u] > rad) break;
                        if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1)) { cur_a += avail[q]; near_g += G.growth[q]; }
                    }
                    if (cur_a >= c || cur_a + 3 * near_g < c) continue;
                    double sc = (double)g * (in_plan ? 52.0 : 38.0) / (c + md * 3.0);
                    if (sc > best_sc) { best_sc = sc; best_u = u; best_rad = rad; }
                }
                if (best_u >= 0) {
                    int cnt = 0;
                    for (int ni = 1; ni < N && cnt < 2; ++ni) {
                        int q = G.nbrs[best_u][ni]; if (G.dist[q][best_u] > best_rad) break;
                        if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1)) { hold_for_expand[q] = true; ++cnt; }
                    }
                }
            }
        }

        step_unpinning_forks();

        for (int iter = 0; iter < 16; ++iter) {
            int best_v = -1, best_arr = -1, best_send = 0;
            double best_sc = 0.0;
            bool best_is_neu = false, best_use_unpin = false;

            for (int v = 0; v < N; ++v) {
                if (end_own[v] == 1) continue;
                if (min_cap(v, std::max(1, max_t[v])) == 0) continue;
                if (own[v] == 0 && end_own[v] == 2) continue;

                bool is_neu = (own[v] == 0);
                if (!is_neu && (pol.fortress || pol.eg_safe_neu_fort || pol.econ_first || pol.superhub_mass || v == pol.ban_attack_node)) continue;

                int min_my_any = 99, min_my_av = 99, min_my_cap = 99;
                for (int ni = 1; ni < N; ++ni) {
                    int q = G.nbrs[v][ni];
                    if (own[q] != 1) continue;
                    int d = G.dist[q][v];
                    if (min_my_any == 99) min_my_any = d;
                    if (min_my_av == 99 && avail[q] > 0) min_my_av = d;
                    if (min_my_cap == 99 && (avail[q] + def_reserved[q] + garrison_reserved[q] + 2 * G.growth[q] >= 10)) min_my_cap = d;
                }
                if (min_my_cap == 99) min_my_cap = min_my_any;

                if (is_neu) {
                    if (min_my_av > MAXH || has_me_fleet[v]) continue;
                    int max_arr = std::min(MAXH, min_my_av + 3);
                    for (int arr_t = min_my_av; arr_t <= max_arr; ++arr_t) {
                        int ra = G.max_turns - (turn + arr_t - 1);
                        if (ra <= 0) break;
                        int need = min_cap(v, arr_t);
                        if (need <= 0 || need > 100000) continue;
                        int g = G.growth[v], net_eg = g * ra - (need - 1);
                        if (net_eg <= 0) continue;

                        int sum_a = 0, sum_closer = 0, closer_g = 0; bool fragile = false;
                        for (int ni = 1; ni < N; ++ni) {
                            int q = G.nbrs[v][ni], d = G.dist[q][v]; if (d > arr_t) break;
                            if (own[q] == 1) {
                                if (g <= 2 && hold_for_expand[q] && !(mem.opening_plan_mask & (1u << v))) continue;
                                sum_a += avail[q];
                                if (d < arr_t) { sum_closer += avail[q]; closer_g += G.growth[q]; if (avail[q] > 0 && troops[q] <= 4 && G.growth[q] <= 2) fragile = true; }
                            }
                        }
                        if (sum_a < need) continue;
                        if (arr_t > min_my_av && fragile && (need - sum_closer) > need / 2) continue;
                        if (arr_t >= min_my_av + 2 && sum_closer + closer_g >= need) continue;

                        int min_en_d = min_en_eff_dist(v, arr_t);
                        int en_unreact_snipe = en_unreactable_snipe_threat(v, arr_t, min_my_cap);
                        if (pol.eg_safe_neu_fort && (net_eg < 6 || min_my_cap >= min_en_d || en_unreact_snipe > 0)) continue;
                        int extra_over = 0; double risk_m = 1.0;

                        if (en_unreact_snipe >= g + 2) {
                            if (en_unreact_snipe <= 12 && sum_a >= need + en_unreact_snipe + 2 && g >= 3) { extra_over = en_unreact_snipe + 2; risk_m = 0.72; }
                            else continue;
                        } else if (min_en_d <= arr_t + 1) {
                            int my_react_snipe = 0, en_snipe_tot = 0;
                            for (int ni = 1; ni < N; ++ni) {
                                int q = G.nbrs[v][ni], d = G.dist[q][v];
                                if (d < min_en_d && own[q] == 1) my_react_snipe += avail[q] + def_reserved[q] + garrison_reserved[q] + (min_en_d - d) * G.growth[q];
                                if (d <= arr_t + 1 && own[q] == 2) en_snipe_tot += (int)(en_avail[q] * en_free_frac[q]) + std::max(0, arr_t + 1 - d) * G.growth[q] / 2;
                            }
                            if (arr_t >= 7 && need >= 14 && my_react_snipe - need < en_snipe_tot / 2 && min_en_d <= arr_t) continue;
                            if (my_react_snipe - need < en_snipe_tot && need > 14) risk_m = 0.38; else risk_m = 0.85;
                        }

                        double ratio = (double)(need - 1) / g;
                        bool safe_backyard = (min_my_cap < min_en_d && en_unreact_snipe == 0);
                        if (turn < 26 && my_tot < 300) {
                            if (ratio > 18.5 && (my_tot - (need - 1) < en_tot + 20 || need > my_tot * 0.16)) continue;
                            if (ratio > 27.0 && (my_tot - (need - 1) < en_tot * 1.15 + 35 || need > my_tot * 0.09)) continue;
                        } else if (ratio > 18.5) {
                            if (safe_backyard && net_eg >= 20) { if (need > my_tot * ((ratio > 30.0 && turn < 45) ? 0.15 : 0.22)) continue; }
                            else { if (my_tot - (need - 1) < en_tot + 25 || need > my_tot * 0.14) continue; }
                        }

                        double hor = std::min((double)ra, turn < 25 ? 42.0 : 58.0);
                        double net_v = g * std::max(0.0, hor - arr_t) - (need - 1);
                        if (net_v <= 0) { if (net_eg >= 20 && safe_backyard) net_v = net_eg * 0.22; else continue; }
                        double terr = 0.0;
                        for (int w = 0; w < N; ++w) if (w != v && own[w] != 1 && G.dist[v][w] <= 6) {
                            int cur_d = 99; for (int q = 0; q < N; ++q) if (own[q] == 1) cur_d = std::min(cur_d, (int)G.dist[q][w]);
                            if (G.dist[v][w] < cur_d) terr += (double)G.growth[w] * (cur_d - G.dist[v][w]) / (G.dist[v][w] + 3.0);
                        }
                        double pb = arr_t + (double)(need - 1) / g;
                        double sc = risk_m * (net_v + 1.5 * terr + 1.0) / (pb + 3.0) * (1.0 + 0.14 * g);
                        if (turn <= 10 && (mem.opening_plan_mask & (1u << v))) sc *= 1.30;
                        if (min_en_d < 20) sc *= (1.0 + 0.015 * (20 - min_en_d));
                        if (sc > best_sc) { best_sc = sc; best_v = v; best_arr = arr_t; best_send = need + extra_over; best_is_neu = true; best_use_unpin = false; }
                        break;
                    }
                } else {
                    bool already_fl = false;
                    for (int k = 2; k <= MAXH; ++k) if (in_fl[v][1][k] > 0) { already_fl = true; break; }
                    int earliest_t = (own[v] == 1 && first_lost[v] > 0) ? (first_lost[v] + 1) : 2;
                    uint32_t vmask = (1u << v);
                    bool allow_trade = desperate || endgame || pol.breakthrough || pol.siege_stream || (behind && turn > 35);

                    int prev_d = -1;
                    for (int ni = 1; ni < N; ++ni) {
                        int q = G.nbrs[v][ni];
                        if (own[q] != 1 || unpinned_pool(q, vmask, allow_trade) <= 0) continue;
                        int arr_t = G.dist[q][v];
                        if (arr_t == prev_d || arr_t < earliest_t) continue;
                        prev_d = arr_t;
                        if (arr_t > MAXH) break;
                        int ra = G.max_turns - (turn + arr_t - 1);
                        if (ra <= 0) break;

                        int bn = min_cap(v, arr_t);
                        if (bn <= 0 || bn > 100000) continue;

                        int er = 0;
                        for (int ej = 1; ej < N; ++ej) {
                            int e = G.nbrs[v][ej], de = G.dist[e][v]; if (de >= arr_t) break;
                            int wt = arr_t - de;
                            if (own[e] == 2) {
                                int e_in = 0; for (int k = 1; k <= std::min(wt, MAXH); ++k) e_in += in_fl[e][2][k];
                                int g_pct = (arr_t >= 7) ? 78 : 62;
                                er += (int)(en_avail[e] * en_free_frac[e]) + e_in + (wt * G.growth[e] * g_pct) / 100;
                            } else if (end_own[e] == 2 && first_en_any[e] > 0 && first_en_any[e] <= wt) {
                                er += tl_tr[e][first_en_any[e]] + ((wt - first_en_any[e]) * G.growth[e] * 65) / 100;
                            } else if (wt >= 1 && tl_own[e][wt] == 2) er += tl_tr[e][wt];
                        }
                        if (already_fl && er > 5 && !pol.siege_stream) continue;
                        if (er > 0 && en_cnt > 2 && !endgame && arr_t > 10) continue;
                        if (er == 0 && en_cnt > 2 && !endgame && arr_t > 13) continue;

                        double rf = desperate ? 0.58 : (behind ? 0.70 : (endgame ? 0.45 : 0.88));
                        if (pol.breakthrough || pol.siege_stream) rf *= 0.80;
                        if (my_tot > en_tot * 1.22) rf *= 0.78;
                        int eff_need = bn + (int)(er * rf);

                        int sum_plain = 0, sum_unpin = 0;
                        for (int qi = 1; qi < N; ++qi) {
                            int sq = G.nbrs[v][qi]; if (G.dist[sq][v] > arr_t) break;
                            if (own[sq] == 1) { sum_plain += avail[sq]; sum_unpin += unpinned_pool(sq, vmask, allow_trade); }
                        }
                        bool can_unpin = (er == 0) || (sum_unpin >= bn + er + 8) || pol.breakthrough || pol.siege_stream || (behind && turn > 35) || endgame;
                        int use_sum = can_unpin ? sum_unpin : sum_plain;
                        if (use_sum < eff_need) continue;
                        bool need_unpin = (sum_plain < eff_need);

                        int send_n = bn + (er > 0 ? std::min(er + 3, (int)(er * std::min(0.76, rf * 0.90) + 4)) : 1);
                        if (send_n > use_sum) send_n = use_sum;

                        double swing = 2.0 * G.growth[v] * std::min((double)ra, 48.0);
                        double unreact = (er == 0) ? 2.6 : 1.0;
                        double urg = desperate ? 2.4 : (behind ? 1.50 : (endgame ? 2.2 : 1.0));
                        if (pol.breakthrough || pol.siege_stream) urg *= 1.35;
                        if (en_cnt <= 2) urg *= 3.5;
                        if (own[v] == 1 && first_lost[v] > 0) urg *= 1.35;
                        double sc = urg * unreact * swing / (send_n + arr_t * 3.0 + 5.0);
                        if (need_unpin && er > 0 && !behind && !endgame && !pol.breakthrough) sc *= 0.82;
                        if (sc > best_sc) { best_sc = sc; best_v = v; best_arr = arr_t; best_send = send_n; best_is_neu = false; best_use_unpin = need_unpin; }
                    }
                }
            }
            if (best_v < 0 || best_sc < 0.35) break;

            if (best_is_neu) {
                int rem = best_send;
                for (int ni = 1; ni < N && rem > 0; ++ni) {
                    int q = G.nbrs[best_v][ni], d = G.dist[q][best_v]; if (d >= best_arr) break;
                    if (own[q] == 1 && avail[q] > 0) {
                        if (G.growth[best_v] <= 2 && hold_for_expand[q] && !(mem.opening_plan_mask & (1u << best_v))) continue;
                        int tk = std::min(avail[q], rem); avail[q] -= tk; def_reserved[q] += tk; add_me[best_v][best_arr] += tk; rem -= tk;
                    }
                }
                for (int ni = 1; ni < N && rem > 0; ++ni) {
                    int q = G.nbrs[best_v][ni], d = G.dist[q][best_v]; if (d > best_arr) break;
                    if (d == best_arr && own[q] == 1 && avail[q] > 0) {
                        if (G.growth[best_v] <= 2 && hold_for_expand[q] && !(mem.opening_plan_mask & (1u << best_v))) continue;
                        int sd = std::min(avail[q], rem); issue(q, best_v, sd); rem -= sd;
                    }
                }
                if (!has_en_fleet[best_v]) { end_own[best_v] = 1; if (first_me_cap[best_v] < 0) first_me_cap[best_v] = best_arr; }
            } else {
                uint32_t vmask = (1u << best_v);
                bool allow_trade = desperate || endgame || pol.breakthrough || pol.siege_stream || (behind && turn > 35);
                auto q_pool = [&](int q) { return best_use_unpin ? unpinned_pool(q, vmask, allow_trade) : avail[q]; };
                auto do_send = [&](int q, int k) { if (best_use_unpin) issue_with_garrison(q, best_v, k, vmask); else issue(q, best_v, k); };

                int near_av = 0;
                for (int ni = 1; ni < N; ++ni) { int q = G.nbrs[best_v][ni]; if (G.dist[q][best_v] >= best_arr) break; if (own[q] == 1) near_av += q_pool(q); }
                bool do_sync = (near_av > 0 && (best_send - near_av) >= 6 && best_arr >= 4 && !endgame && !best_use_unpin);
                int rem = best_send;
                if (do_sync) {
                    for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[best_v][ni], d = G.dist[q][best_v]; if (d >= best_arr) break; if (own[q] == 1 && avail[q] > 0) { int tk = std::min(avail[q], rem); avail[q] -= tk; def_reserved[q] += tk; add_me[best_v][best_arr] += tk; rem -= tk; } }
                    for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[best_v][ni], d = G.dist[q][best_v]; if (d > best_arr) break; if (d == best_arr && own[q] == 1 && avail[q] > 0) { int sd = std::min(avail[q], rem); issue(q, best_v, sd); rem -= sd; } }
                } else {
                    for (int ni = 1; ni < N && rem > 0; ++ni) { int q = G.nbrs[best_v][ni]; if (G.dist[q][best_v] > best_arr) break; if (own[q] == 1) { int p = q_pool(q); if (p > 0) { int sd = std::min(p, rem); do_send(q, sd); rem -= sd; } } }
                }
            }
        }

        if (!pol.fortress && rem_turns <= 24 && rem_turns >= 3 && (my_proj <= en_proj + 25 || pol.eg_blitz_all)) {
            struct EG { int v, d, bn, er; double sc; };
            EG egs[MAXN]; int neg = 0;
            for (int v = 0; v < N; ++v) {
                if (own[v] != 2 || end_own[v] == 1) continue;
                int min_d = 99;
                for (int ni = 1; ni < N; ++ni) { int q = G.nbrs[v][ni]; if (own[q] == 1 && (avail[q] + garrison_reserved[q]) > 0) { min_d = G.dist[q][v]; break; } }
                if (min_d >= rem_turns) continue;
                int bn = min_cap(v, min_d);
                if (bn <= 0 || bn > 100000) continue;
                int er = 0; for (int e = 0; e < N; ++e) if (e != v && own[e] == 2 && G.dist[e][v] < min_d) er += en_avail[e];
                egs[neg++] = {v, min_d, bn, er, (double)(2 * G.growth[v] * (rem_turns - min_d)) / (bn + er * 0.4 + 5.0)};
            }
            std::sort(egs, egs + neg, [](const EG& a, const EG& b) { return a.sc > b.sc; });
            for (int ei = 0; ei < neg; ++ei) {
                const auto& eg = egs[ei];
                int need = eg.bn + (eg.er > 0 ? std::min(eg.er, eg.er / 2 + 3) : 0);
                int pool = 0;
                for (int q = 0; q < N; ++q) if (own[q] == 1 && G.dist[q][eg.v] <= eg.d) {
                    int keep_eg = 0;
                    if (!pol.eg_blitz_all) for (int e = 0; e < N; ++e) if (own[e] == 2 && G.dist[e][q] < rem_turns - 1 && G.dist[e][q] <= 4) keep_eg = std::max(keep_eg, en_avail[e]);
                    pool += avail[q] + std::max(0, garrison_reserved[q] - keep_eg);
                }
                if (pool < need) continue;
                int rem = need;
                for (int ni = 1; ni < N && rem > 0; ++ni) {
                    int q = G.nbrs[eg.v][ni]; if (G.dist[q][eg.v] > eg.d) break;
                    if (own[q] != 1) continue;
                    int keep_eg = 0;
                    if (!pol.eg_blitz_all) for (int e = 0; e < N; ++e) if (own[e] == 2 && G.dist[e][q] < rem_turns - 1 && G.dist[e][q] <= 4) keep_eg = std::max(keep_eg, en_avail[e]);
                    int can = avail[q] + std::max(0, garrison_reserved[q] - keep_eg);
                    if (can > 0) { int sd = std::min(can, rem); issue_with_garrison(q, eg.v, sd, (1u << eg.v)); rem -= sd; }
                }
            }
        }

        bool any_fd = false;
        for (int i = 0; i < N; ++i) if (front_def[i] > 0) any_fd = true;
        if (!any_fd && rem_turns > 35) {
            int best_u = -1, best_rad = 0, best_maxq = 2; double best_sc = 0.0;
            for (int u = 0; u < N; ++u) {
                if (own[u] != 0 || end_own[u] != 0 || has_me_fleet[u]) continue;
                int g = G.growth[u], cost = troops[u] + 1, md = 99, ed = 99;
                for (int ni = 1; ni < N; ++ni) {
                    int q = G.nbrs[u][ni];
                    if (md == 99 && own[q] == 1) md = G.dist[q][u];
                    if (ed == 99 && (own[q] == 2 || end_own[q] == 2)) ed = G.dist[q][u];
                    if (md < 99 && ed < 99) break;
                }
                if (md >= ed || md > 7 || en_unreactable_snipe_threat(u, md + 2, md) >= g + 2) continue;
                int net_eg = g * (rem_turns - md - 2) - (cost - 1);
                if (net_eg < 25) continue;
                bool early_good = (turn <= 38 && (double)cost / g <= 14.5 && md <= 6);
                bool backyard = (turn >= 24 && my_tot >= 260 && cost <= my_tot * 0.22 && md + 1 <= ed);
                if (!early_good && !backyard) continue;
                int max_w = early_good ? 2 : 5, max_q = early_good ? 2 : 3, rad = std::max(md, std::min(md + 3, ed - 1));
                int cur_a = 0, near_g = 0, cnt_q = 0;
                for (int ni = 1; ni < N && cnt_q < max_q; ++ni) {
                    int q = G.nbrs[u][ni]; if (G.dist[q][u] > rad) break;
                    if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1)) { cur_a += avail[q]; near_g += G.growth[q]; ++cnt_q; }
                }
                if (cur_a >= cost || cur_a + max_w * near_g < cost) continue;
                double sc = (double)net_eg / (cost + md * 4.0) * (early_good ? 2.0 : 1.0);
                if (sc > best_sc) { best_sc = sc; best_u = u; best_rad = rad; best_maxq = max_q; }
            }
            if (best_u >= 0) {
                int cnt_q = 0;
                for (int ni = 1; ni < N && cnt_q < best_maxq; ++ni) {
                    int q = G.nbrs[best_u][ni]; if (G.dist[q][best_u] > best_rad) break;
                    if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1)) { hold_for_expand[q] = true; ++cnt_q; }
                }
            }
        }
    }

    void step_equilibrium_logistics() {
        if (rem_turns <= 2 || pol.pure_eg_fortress) return;
        auto is_valid_dest = [&](int src, int q) -> bool {
            if (q == src || turn + G.dist[src][q] - 1 >= G.max_turns) return false;
            if (own[q] == 1) return (max_t[q] == 0 || end_own[q] == 1);
            if (own[q] == 0 && end_own[q] == 1 && !has_en_fleet[q] && first_me_cap[q] > 0) return G.dist[src][q] >= first_me_cap[q];
            if (own[q] == 2 && end_own[q] == 1 && first_me_cap[q] > 0 && first_me_cap[q] <= 6 && G.dist[src][q] <= 7) return G.dist[src][q] >= first_me_cap[q];
            return false;
        };

        int edist[MAXN]; double threat[MAXN]{}; bool any_en = (en_cnt > 0);
        for (int i = 0; i < N; ++i) {
            int md = 99; double th = 0.0;
            for (int e = 0; e < N; ++e) if (own[e] == 2) {
                int d = G.dist[i][e]; if (d < md) md = d;
                th += (troops[e] + 15.0 * G.growth[e]) / (d * d + 1.0);
            }
            if (!any_en) for (int u = 0; u < N; ++u) if (own[u] != 1) md = std::min(md, (int)G.dist[i][u]);
            edist[i] = md; threat[i] = th;
        }

        if (mem.stage_hub >= 0) {
            bool ok = (own[mem.stage_hub] == 1 && (max_t[mem.stage_hub] == 0 || end_own[mem.stage_hub] == 1) &&
                       mem.stage_target >= 0 && own[mem.stage_target] == 0 && end_own[mem.stage_target] == 0 && !has_me_fleet[mem.stage_target]);
            if (!ok) { mem.stage_hub = -1; mem.stage_target = -1; }
        }
        if (mem.stage_hub < 0 && !pol.fortress && !pol.superhub_mass && !pol.flank_shift && turn >= 10 && turn <= 55 && rem_turns > 45) {
            double best_st = 0.0; int bs = -1, bu = -1;
            for (int u = 0; u < N; ++u) {
                if (own[u] != 0 || end_own[u] != 0 || has_me_fleet[u]) continue;
                int g = G.growth[u], cost = troops[u] + 1;
                if (g < 3 || (double)(cost - 1) / g > 14.0) continue;
                int ed = min_en_eff_dist(u, 6), bq = -1, bdq = 99;
                for (int ni = 1; ni < N; ++ni) {
                    int q = G.nbrs[u][ni], dq = G.dist[q][u]; if (dq >= ed || dq > 5) break;
                    if (own[q] == 1 && (max_t[q] == 0 || end_own[q] == 1)) { bq = q; bdq = dq; break; }
                }
                if (bq >= 0 && avail[bq] < cost && avail[bq] + 3 * G.growth[bq] < cost) {
                    double sc = (double)g * 35.0 / (cost + bdq * 4.0);
                    if (sc > best_st) { best_st = sc; bs = bq; bu = u; }
                }
            }
            if (bs >= 0) { mem.stage_hub = bs; mem.stage_target = bu; }
        }

        int hammer_hub = -1;
        bool want_hammer = any_en && !pol.fortress &&
            (pol.superhub_mass || pol.flank_shift || pol.breakthrough || (behind && turn > 26) || (turn > 36 && my_g <= en_g + 2) || (fork_plan_launchpad >= 0 && turn > 28));
        if (want_hammer) {
            std::pair<double, int> hubs[MAXN]; int nh = 0;
            double cur_h = -1.0;
            for (int q = 0; q < N; ++q) {
                if (own[q] != 1 || (max_t[q] > 0 && end_own[q] != 1)) continue;
                double qb = -1.0;
                for (int e = 0; e < N; ++e) {
                    if (own[e] != 2) continue;
                    int d = G.dist[q][e], er = 0;
                    for (int e2 = 0; e2 < N; ++e2) if (e2 != e && own[e2] == 2 && G.dist[e2][e] < d) er += en_avail[e2];
                    double sc = ((er == 0) ? 2.4 : 1.0) * (G.growth[e] * 15.0 + 10.0) / (d * d + 0.03 * (troops[e] + er) + 2.0);
                    if (sc > qb) qb = sc;
                }
                if (q == fork_plan_launchpad) qb *= 1.30;
                if (q == mem.hammer_hub) cur_h = qb;
                if (qb > 0) hubs[nh++] = {qb, q};
            }
            std::sort(hubs, hubs + nh, [](auto& a, auto& b) { return a.first > b.first; });
            if (nh > 0) {
                if (pol.flank_shift && nh >= 2) {
                    // Pick 2nd-best front hub (or one != current hammer_hub) to flank-shift stalemates!
                    hammer_hub = (hubs[0].second == mem.hammer_hub) ? hubs[1].second : hubs[1].second;
                    mem.hammer_hub = hammer_hub;
                } else if (mem.hammer_hub >= 0 && cur_h > 0 && hubs[0].first < cur_h * 1.40) {
                    hammer_hub = mem.hammer_hub;
                } else {
                    hammer_hub = hubs[0].second;
                    mem.hammer_hub = hammer_hub;
                }
            }
        } else if (!pol.fortress) {
            mem.hammer_hub = -1;
        }

        double pot[MAXN];
        for (int i = 0; i < N; ++i) {
            pot[i] = -10.0 * edist[i] + 0.08 * threat[i];
            if (i == hammer_hub) pot[i] += ((pol.superhub_mass || pol.flank_shift) ? 35.0 : 18.0);
            if (i == mem.stage_hub) pot[i] += 14.0;
            if (front_def[i] > 0) pot[i] += 28.0;
            if (superhub_def[i] > 0) pot[i] += 22.0;
        }

        for (int i = 0; i < N; ++i) {
            if (own[i] != 1 || avail[i] <= 0 || hold_for_expand[i]) continue;
            int free_send = avail[i];
            if (superhub_floor[i] > 0 && front_def[i] <= 0) free_send = std::min(free_send, std::max(0, kept_troops(i) - superhub_floor[i]));
            if (free_send <= 0) continue;

            int bq = -1; double bsc = -1e18;
            for (int q = 0; q < N; ++q) {
                if (!is_valid_dest(i, q) || own[q] != 1 || front_def[q] <= 0 || pot[q] <= pot[i]) continue;
                int d = G.dist[i][q];
                if (edist[q] >= edist[i] && d > 6) continue;
                if (edist[q] < edist[i] && d + edist[q] - edist[i] > 4) continue;
                double sc = (double)front_def[q] * G.growth[q] / (d * d + 2.0);
                if (sc > bsc) { bsc = sc; bq = q; }
            }
            if (bq >= 0) {
                int direct = G.dist[i][bq], hop = bq;
                for (int m = 0; m < N; ++m) if (m != bq && is_valid_dest(i, m) && G.dist[i][m] + G.dist[m][bq] == direct && G.dist[i][m] < direct) { hop = m; break; }
                int sd = std::min(free_send, front_def[bq]);
                issue(i, hop, sd); front_def[bq] -= sd; free_send -= sd;
                if (free_send <= 0) continue;
            }

            int bsh = -1; double bshs = -1e18;
            for (int q = 0; q < N; ++q) {
                if (!is_valid_dest(i, q) || own[q] != 1 || superhub_def[q] <= 0 || pot[q] <= pot[i]) continue;
                int d = G.dist[i][q]; if (d > 10) continue;
                double sc = (double)superhub_def[q] * (G.growth[q] + 1) / (d * d + 3.0);
                if (sc > bshs) { bshs = sc; bsh = q; }
            }
            if (bsh >= 0) {
                int direct = G.dist[i][bsh], hop = bsh;
                for (int m = 0; m < N; ++m) if (m != bsh && is_valid_dest(i, m) && G.dist[i][m] + G.dist[m][bsh] == direct && G.dist[i][m] < direct) { hop = m; break; }
                int sd = std::min(free_send, superhub_def[bsh]);
                issue(i, hop, sd); superhub_def[bsh] -= sd; free_send -= sd;
                if (free_send <= 0) continue;
            }

            if (!pol.fortress) {
                int bcap = -1; double bcaps = -1e18;
                for (int q = 0; q < N; ++q) {
                    if (own[q] != 2 || end_own[q] != 1 || first_me_cap[q] <= 0 || first_me_cap[q] > 6) continue;
                    int d = G.dist[i][q];
                    if (d < first_me_cap[q] || d > 6 || !is_valid_dest(i, q)) continue;
                    if (tl_tr[q][first_me_cap[q]] < 12) { double sc = (double)G.growth[q] / (d + 1.0); if (sc > bcaps) { bcaps = sc; bcap = q; } }
                }
                if (bcap >= 0) { int sd = std::min(free_send, 12); issue(i, bcap, sd); free_send -= sd; if (free_send <= 0) continue; }
            }

            if (mem.stage_hub >= 0 && i != mem.stage_hub && mem.stage_target >= 0 && is_valid_dest(i, mem.stage_hub) && pot[mem.stage_hub] > pot[i]) {
                int need_st = (troops[mem.stage_target] + 1) - kept_troops(mem.stage_hub);
                for (int k = 1; k <= 6 && k <= MAXH; ++k) need_st -= (in_fl[mem.stage_hub][1][k] + add_me[mem.stage_hub][k]);
                if (need_st > 0 && G.dist[i][mem.stage_hub] <= 7) {
                    int sd = std::min(free_send, need_st); issue(i, mem.stage_hub, sd); free_send -= sd;
                    if (free_send <= 0) continue;
                }
            }

            if (hammer_hub >= 0 && i != hammer_hub && is_valid_dest(i, hammer_hub) && pot[hammer_hub] > pot[i] &&
                (pol.superhub_mass || pol.flank_shift || edist[hammer_hub] < edist[i] || (edist[hammer_hub] == edist[i] && G.dist[i][hammer_hub] <= 7))) {
                int direct = G.dist[i][hammer_hub], hop = hammer_hub;
                for (int m = 0; m < N; ++m) if (m != hammer_hub && is_valid_dest(i, m) && G.dist[i][m] + G.dist[m][hammer_hub] == direct && G.dist[i][m] < direct) { hop = m; break; }
                issue(i, hop, free_send);
                continue;
            }

            int bf = -1; double bfv = -1e18;
            for (int q = 0; q < N; ++q) {
                if (!is_valid_dest(i, q) || edist[q] >= edist[i]) continue;
                int d = G.dist[i][q], detour = (d + edist[q]) - edist[i];
                if (detour > 2) continue;
                double val = (edist[i] - edist[q]) * 2.5 - detour * 5.0 - d * 0.65 + threat[q] * 0.14;
                if (q == hammer_hub) val += 4.0;
                double q_tr = (own[q] == 1 ? kept_troops(q) : tl_tr[q][max_t[q]]) + 1.0;
                val += 5.0 * threat[q] / (q_tr + 20.0);
                if (val > bfv) { bfv = val; bf = q; }
            }
            if (bf >= 0) issue(i, bf, free_send);
        }
    }

    OrderList solve() {
        step_reactive_defense();
        step_front_garrison_and_superhub();
        step_complete_waves();
        step_snipes_and_intercepts();
        step_combat_and_expansion();
        step_equilibrium_logistics();
        return orders;
    }
};

// ============================================================================
// EVALUATION & SIMULTANEOUS-MOVE SEARCH COORDINATOR
// ============================================================================
static inline double sigmoid(double x) {
    if (x > 18.0) return 1.0;
    if (x < -18.0) return 0.0;
    return 1.0 / (1.0 + std::exp(-x));
}

static double eval_win_prob(const FastState& fs, bool is_terminal) {
    int t1, t2, g1, g2; bool a1, a2;
    fs.totals(t1, t2, g1, g2, a1, a2);
    if (!a1 && !a2) return 0.5;
    if (!a1) return 0.0;
    if (!a2) return 1.0;
    if (is_terminal || fs.turn > G.max_turns) {
        int diff = t1 - t2;
        if (diff > 0) return 0.95 + 0.05 * std::tanh(diff / 120.0);
        if (diff < 0) return 0.05 + 0.05 * std::tanh(diff / 120.0);
        return 0.5;
    }
    int rem = std::max(0, G.max_turns - fs.turn + 1);
    double g_mult = std::min((double)rem, (fs.turn <= 25) ? 24.0 : 42.0);
    double adv = (double)(t1 - t2) + g_mult * (double)(g1 - g2);
    double scale = std::max(85.0, 0.24 * (double)(t1 + t2 + 100));
    return sigmoid(adv / scale);
}

struct T1Cand {
    OrderList orders;
    uint32_t followup_mask = 0;
    double econ_score = 0.0;
};

struct T1Suite {
    std::vector<T1Cand> cands;
    T1Cand best_econ;
    T1Cand best_safe;
    T1Cand best_fast;
    T1Cand best_vulture;
    T1Cand best_full;
};

static T1Suite generate_turn1_suite(const FastState& fs, int who, int max_cands) {
    T1Suite suite;
    int home = -1, ehome = -1;
    for (int i = 0; i < G.N; ++i) {
        if (fs.own[i] == who) home = i;
        else if (fs.own[i] == 3 - who) ehome = i;
    }
    if (home < 0 || ehome < 0) return suite;

    int d_ehome[MAXN];
    for (int i = 0; i < G.N; ++i) d_ehome[i] = G.dist[ehome][i];
    int d_hh = G.dist[home][ehome];

    bool has_center = false; int max_cg = 0;
    int safe_nodes[MAXN], nsafe = 0;
    for (int i = 0; i < G.N; ++i) {
        if (fs.own[i] != 0) continue;
        int dm = G.dist[home][i], de = d_ehome[i];
        int c = fs.tr[i] + 1, g = G.growth[i];
        if (de <= dm && c <= 55 && g >= 3) { has_center = true; max_cg = std::max(max_cg, g); }
        if (dm > de) continue;
        if (dm == de && (c > 16 || dm >= 7)) continue;
        // Let the 4-opponent Turn-1 Matrix (incl. Vulture O2) evaluate de == dm+1 honestly (fixes s104, s153, s162!)
        if ((double)(c - 1) / g > 21.5 || g * std::max(0, 34 - dm) <= c - 1) continue;
        safe_nodes[nsafe++] = i;
    }
    std::sort(safe_nodes, safe_nodes + nsafe, [&](int a, int b) {
        int da = G.dist[home][a], db = G.dist[home][b];
        double sa = (double)(G.growth[a] * (32 - da) - fs.tr[a] + 15) / (da + (double)fs.tr[a] / G.growth[a] + 2.0);
        double sb = (double)(G.growth[b] * (32 - db) - fs.tr[b] + 15) / (db + (double)fs.tr[b] / G.growth[b] + 2.0);
        return sa > sb;
    });

    int K = std::min(nsafe, 11);
    int full_budget = fs.tr[home];
    int snipe_res = has_center ? std::max(0, max_cg + 3 - G.growth[home]) : 0;

    EconState root;
    root.owned_mask = (1u << home);
    root.claimed_mask = (1u << home);
    for (int i = 0; i < G.N; ++i) root.tr[i] = fs.tr[i];

    auto snapshot_wealth = [&](const EconState& es, double g_w) -> double {
        double tr_tot = 0.0; int g_tot = 0; double fwd = 0.0;
        for (int i = 0; i < G.N; ++i) {
            if (es.owned_mask & (1u << i)) {
                tr_tot += es.tr[i]; g_tot += G.growth[i];
                if (d_ehome[i] < d_hh) fwd += 0.16 * G.growth[i] * (d_hh - d_ehome[i]);
            }
        }
        for (int k = 1; k <= MAXH; ++k) {
            int slot = (es.tick + k) & MASK;
            uint32_t m = es.fl_mask[slot];
            while (m) {
                int p = __builtin_ctz(m); m &= m - 1;
                int f = es.fl[p][slot];
                if (es.owned_mask & (1u << p)) tr_tot += f;
                else if (es.claimed_mask & (1u << p)) tr_tot += (f - es.tr[p]) + G.growth[p] * std::max(0.0, g_w - k);
                else tr_tot += f;
            }
        }
        return tr_tot + g_w * g_tot + fwd;
    };

    auto eval_subset = [&](int mask, uint32_t& out_fm) -> double {
        EconState es = root;
        for (int b = 0; b < K; ++b) if (mask & (1 << b)) {
            int id = safe_nodes[b]; es.send(home, id, fs.tr[id] + 1); es.claimed_mask |= (1u << id);
        }
        es.advance_one();
        out_fm = 0; double score = 0.0;
        for (int t = 2; t <= 18; ++t) {
            for (int it = 0; it < 4; ++it) {
                int best_u = -1, best_r = 99; double best_sc = 0.0;
                for (int idx = 0; idx < nsafe; ++idx) {
                    int u = safe_nodes[idx];
                    if (es.claimed_mask & (1u << u)) continue;
                    int g = G.growth[u], c = es.tr[u] + 1, md = 99;
                    for (int ni = 1; ni < G.N; ++ni) { int q = G.nbrs[u][ni]; if ((es.owned_mask & (1u << q)) && es.tr[q] > 0) { md = G.dist[q][u]; break; } }
                    if (md > 12 || md >= d_ehome[u]) continue;
                    for (int r = md; r <= std::min(12, md + 2); ++r) {
                        int sum = 0; for (int ni = 1; ni < G.N; ++ni) { int q = G.nbrs[u][ni]; if (G.dist[q][u] > r) break; if (es.owned_mask & (1u << q)) sum += es.tr[q]; }
                        if (sum < c) continue;
                        double pb = r + (double)(c - 1) / g, net = g * std::max(0.0, 32.0 - t - r) - (c - 1);
                        if (net <= 0) break;
                        double sc = (net + 8.0) / (pb + 2.0) * (1.0 + 0.16 * g);
                        if (d_ehome[u] == r) sc *= 0.6;
                        if (sc > best_sc) { best_sc = sc; best_u = u; best_r = r; }
                        break;
                    }
                }
                if (best_u < 0) break;
                int rem = es.tr[best_u] + 1;
                for (int ni = 1; ni < G.N && rem > 0; ++ni) {
                    int q = G.nbrs[best_u][ni]; if (G.dist[q][best_u] > best_r) break;
                    if ((es.owned_mask & (1u << q)) && es.tr[q] > 0) { int sd = std::min((int)es.tr[q], rem); es.send(q, best_u, sd); rem -= sd; }
                }
                es.claimed_mask |= (1u << best_u);
                if (t <= 6) out_fm |= (1u << best_u);
            }
            es.advance_one();
            if (t == 8)  score += 0.30 * snapshot_wealth(es, 13.0);
            if (t == 13) score += 0.35 * snapshot_wealth(es, 15.0);
            if (t == 18) score += 0.35 * snapshot_wealth(es, 17.0);
        }
        return score;
    };

    struct RawMask { int mask; uint32_t fm; double sc; double fast_sc; int cost; bool has_near_center; };
    std::vector<RawMask> all;
    all.reserve(256);

    for (int mask = 0; mask < (1 << K); ++mask) {
        int cost = 0; double pen = 0.0; double fast_sc = 0.0; bool nc = false; bool exp_big = false;
        for (int b = 0; b < K; ++b) if (mask & (1 << b)) {
            int id = safe_nodes[b], c = fs.tr[id] + 1;
            cost += c; if (cost > full_budget) break;
            int dm = G.dist[home][id], de = d_ehome[id];
            if (dm == de) { pen += 12.0; nc = true; }
            else if (de == dm + 1 && c >= 18 && dm >= 5) { pen += 0.25 * c; nc = true; }
            if (de <= dm + 2 && c >= 30) exp_big = true;
            double g = G.growth[id], pb = dm + (double)(c - 1) / g;
            fast_sc += (g * std::max(0.0, 28.0 - dm) - (c - 1)) * (1.0 + 0.14 * g) / (pb + 2.5);
        }
        if (cost > full_budget) continue;
        // Liquidity guard (fixes s164!): never leave < 10 troops at home when grabbing an exposed >=30-troop neutral!
        if (exp_big && full_budget - cost < 10) pen += 14.0;
        uint32_t fm = 0;
        double sc = eval_subset(mask, fm) - pen;
        if (cost > full_budget - snipe_res) sc -= 5.0;
        if (has_center) sc += 0.12 * std::min(full_budget - cost, 18);
        all.push_back({mask, fm, sc, fast_sc - pen, cost, nc});
    }

    auto make_cand = [&](const RawMask& rm) -> T1Cand {
        T1Cand c; c.followup_mask = rm.fm; c.econ_score = rm.sc;
        for (int b = 0; b < K; ++b) if (rm.mask & (1 << b)) { int id = safe_nodes[b]; c.orders.add(home, id, fs.tr[id] + 1); }
        return c;
    };
    auto push_unique = [&](const RawMask& rm) {
        if ((int)suite.cands.size() >= max_cands) return;
        T1Cand c = make_cand(rm);
        for (const auto& ex : suite.cands) if (ex.orders.same_as(c.orders)) return;
        suite.cands.push_back(c);
    };

    if (all.empty()) { suite.cands.push_back(T1Cand{}); return suite; }

    // 1. Best Exact Compounding
    std::sort(all.begin(), all.end(), [](const RawMask& a, const RawMask& b) { return a.sc > b.sc; });
    suite.best_econ = make_cand(all[0]);
    for (int i = 0; i < (int)all.size() && (int)suite.cands.size() < 5; ++i) push_unique(all[i]);

    // 2. Guaranteed Safe-Backyard (zero de <= dm+1 risk -> Nash equilibrium vs BOTH Vultures and Safe Expanders!)
    bool found_s = false;
    int pushed_s = 0;
    for (const auto& rm : all) {
        if (!rm.has_near_center) {
            if (!found_s) { suite.best_safe = make_cand(rm); found_s = true; }
            push_unique(rm);
            if (++pushed_s >= 2) break;
        }
    }
    if (!found_s) suite.best_safe = suite.best_econ;

    // 3. Best Guaranteed Liquidity Vulture (cost <= 72 -> keeps >= 28 troops for Turn-2 sniping!)
    bool found_v = false;
    for (const auto& rm : all) if (rm.cost <= full_budget - 28) { suite.best_vulture = make_cand(rm); push_unique(rm); found_v = true; break; }
    if (!found_v) suite.best_vulture = suite.best_econ;

    // 4. Best Fast-Tempo Knapsack (like V10/V1/strong!)
    std::sort(all.begin(), all.end(), [](const RawMask& a, const RawMask& b) { return a.fast_sc > b.fast_sc; });
    suite.best_fast = make_cand(all[0]);
    for (int i = 0; i < (int)all.size() && (int)suite.cands.size() < std::min(12, max_cands); ++i) push_unique(all[i]);

    // 5. Best Full-Spend Aggressive Opener (cost >= 86)
    bool found_f = false;
    for (const auto& rm : all) if (rm.cost >= full_budget - 14) { suite.best_full = make_cand(rm); push_unique(rm); found_f = true; break; }
    if (!found_f) suite.best_full = suite.best_fast;

    return suite;
}

// 5-Style Multi-Opponent Turn-1 Nash Matrix Game (<= 220 ms out of 1000 ms!)
static OrderList decide_turn1_matrix(const FastState& root,
                                     std::chrono::steady_clock::time_point t_start) {
    auto my_suite = generate_turn1_suite(root, 1, 15);
    if (my_suite.cands.empty()) return OrderList{};
    if (my_suite.cands.size() == 1) { g_mem.opening_plan_mask = my_suite.cands[0].followup_mask; return my_suite.cands[0].orders; }

    auto opp_suite = generate_turn1_suite(root, 2, 6);
    std::vector<T1Cand> opp_cands;
    auto push_opp = [&](const T1Cand& c) {
        for (const auto& ex : opp_cands) if (ex.orders.same_as(c.orders)) return;
        opp_cands.push_back(c);
    };
    push_opp(opp_suite.best_econ);    // O0: Exact Compounding
    push_opp(opp_suite.best_safe);    // O1: Safe-Backyard Full Expander (prevents Vulture overfitting!)
    push_opp(opp_suite.best_fast);    // O2: Fast-Tempo Knapsack (V10/V1/strong)
    push_opp(opp_suite.best_vulture); // O3: Guaranteed Vulture Liquidity Sniper!
    push_opp(opp_suite.best_full);    // O4: Full-Spend Aggressive Expander

    double max_econ = my_suite.cands[0].econ_score;
    for (const auto& c : my_suite.cands) max_econ = std::max(max_econ, c.econ_score);

    int best_idx = 0;
    double best_score = -1e18;
    Policy base_pol;

    for (int i = 0; i < (int)my_suite.cands.size(); ++i) {
        auto elapsed_ms = std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::steady_clock::now() - t_start).count();
        if (elapsed_ms > 200 && i > 0) break;

        double min_w = 1e9, sum_w = 0.0;
        for (int j = 0; j < (int)opp_cands.size(); ++j) {
            FastState sim = root;
            MemState m1, m2;
            m1.opening_plan_mask = my_suite.cands[i].followup_mask;
            m2.opening_plan_mask = opp_cands[j].followup_mask;
            sim.advance_turn(my_suite.cands[i].orders, opp_cands[j].orders);

            double w = 0.0;
            for (int t = 2; t <= 24; ++t) {
                OrderList o1 = FastV18(sim, 1, base_pol, m1).solve();
                OrderList o2 = FastV18(sim, 2, base_pol, m2).solve();
                sim.advance_turn(o1, o2);
                if (t == 9)  w += 0.20 * eval_win_prob(sim, false);
                if (t == 14) w += 0.30 * eval_win_prob(sim, false);
                if (t == 19) w += 0.25 * eval_win_prob(sim, false);
                if (t == 24) w += 0.25 * eval_win_prob(sim, false);
            }
            min_w = std::min(min_w, w);
            sum_w += w;
        }
        double avg_w = sum_w / opp_cands.size();
        double prior = 0.00025 * (my_suite.cands[i].econ_score - max_econ);
        double sc = 0.55 * min_w + 0.45 * avg_w + prior;
        if (sc > best_score) { best_score = sc; best_idx = i; }
    }

    g_mem.opening_plan_mask = my_suite.cands[best_idx].followup_mask;
    return my_suite.cands[best_idx].orders;
}

// Priority-Ordered Adaptive 3-Style Opponent-Modeled Search + Exact Turn-200 Endgame Solver (<= 24 ms!)
static OrderList decide_search(const FastState& root,
                               std::chrono::steady_clock::time_point t_start) {
    int rem_turns = G.max_turns - root.turn;
    Policy base_pol;

    MemState mem_base = g_mem;
    OrderList o_base = FastV18(root, 1, base_pol, mem_base).solve();

    bool any_en_fl = false;
    for (int k = 1; k < RING; ++k) if (root.fl_mask[1][(root.tick + k) & MASK]) { any_en_fl = true; break; }
    if (root.turn <= 5 && !any_en_fl) {
        g_mem = mem_base;
        return o_base;
    }

    bool exact_eg = (rem_turns <= 26);
    int horizon = exact_eg ? (rem_turns + 1) : 15;

    struct Cand {
        OrderList first_orders;
        Policy cont_pol;
        int persist_turns;
        MemState after_mem;
    };
    std::vector<Cand> cands;
    cands.reserve(10);
    cands.push_back({o_base, base_pol, 0, mem_base});

    auto add_cand = [&](const Policy& p, int persist) {
        MemState mp = g_mem;
        OrderList om = FastV18(root, 1, p, mp).solve();
        for (const auto& ex : cands) if (ex.first_orders.same_as(om)) return;
        cands.push_back({om, p, persist, mp});
    };

    if (exact_eg) {
        Policy p_fort; p_fort.pure_eg_fortress = true;
        add_cand(p_fort, horizon);

        Policy p_snf; p_snf.eg_safe_neu_fort = true; p_snf.fortress = true;
        add_cand(p_snf, horizon);

        Policy p_blitz; p_blitz.eg_blitz_all = true; p_blitz.breakthrough = true;
        add_cand(p_blitz, 3);

        struct Tgt { int v; double sc; };
        std::vector<Tgt> tgts;
        for (int v = 0; v < G.N; ++v) {
            if (root.own[v] != 2) continue;
            int md = 99;
            for (int q = 0; q < G.N; ++q) if (root.own[q] == 1 && root.tr[q] > 0) md = std::min(md, (int)G.dist[q][v]);
            if (md < rem_turns) tgts.push_back({v, (double)G.growth[v] * (rem_turns - md) / (root.tr[v] + md * G.growth[v] + 5.0)});
        }
        std::sort(tgts.begin(), tgts.end(), [](const Tgt& a, const Tgt& b) { return a.sc > b.sc; });
        for (int i = 0; i < std::min((int)tgts.size(), 4); ++i) {
            Policy pt; pt.force_blitz_node = tgts[i].v; pt.eg_blitz_all = true;
            add_cand(pt, 1);
        }
    } else {
        // Priority-ordered highest-leverage candidates FIRST so critical safety/tactic candidates NEVER truncate!
        // 1. Fortress / Anti-Blowup Lock (catches strong/v9/superhub/v18 blowups!)
        Policy p_fort; p_fort.fortress = true;
        add_cand(p_fort, 3);

        // 2. Hold-Big-Strike verification (whenever Base launches >= 25 troops at an enemy planet!)
        int big_en_tgt = -1, big_amt = 24;
        int sent_to[MAXN]{};
        for (int i = 0; i < o_base.n; ++i) {
            int to = o_base.arr[i].to;
            if (root.own[to] == 2) { sent_to[to] += o_base.arr[i].troops; if (sent_to[to] > big_amt) { big_amt = sent_to[to]; big_en_tgt = to; } }
        }
        if (big_en_tgt >= 0) { Policy p_hold; p_hold.ban_attack_node = big_en_tgt; add_cand(p_hold, 3); }

        // 3. Stalemate-Buster / Aggressive Unpinning Breakthrough
        Policy p_brk; p_brk.breakthrough = true;
        add_cand(p_brk, 3);

        // 4. Super-Hub Sledgehammer Massing
        if (root.turn >= 22) {
            Policy p_mass; p_mass.superhub_mass = true;
            add_cand(p_mass, 3);
        }

        // 5. Econ-First (when neutrals remain in early/mid game)
        if (root.turn <= 55) {
            bool any_neu = false;
            for (int i = 0; i < G.N; ++i) if (root.own[i] == 0) { any_neu = true; break; }
            if (any_neu) { Policy p_econ; p_econ.econ_first = true; add_cand(p_econ, 3); }
        }

        // 6. Flank-Shift Stalemate Breaker (when stalemated in mid/late game)
        if (root.turn >= 34) {
            int t1, t2, g1, g2; bool a1, a2;
            root.totals(t1, t2, g1, g2, a1, a2);
            if (g1 <= g2 + 2) {
                Policy p_flank; p_flank.flank_shift = true;
                add_cand(p_flank, 4);
            }
        }
    }

    if (cands.size() <= 1) {
        g_mem = mem_base;
        return o_base;
    }

    // Adaptive opponent model:
    //   - Turn < 28: 2 crisp opponents (Base + Breakthrough) -> sharp early expansion vs v1/v10!
    //   - Turn >= 28: 3 opponents (Base + Breakthrough + v9-Style Siege Stream) -> ZERO mid/late blowups!
    Policy opp_pols[3];
    opp_pols[0] = base_pol;
    opp_pols[1].breakthrough = true;
    if (exact_eg) opp_pols[1].eg_blitz_all = true;
    opp_pols[2].siege_stream = true;

    int max_opp_try = exact_eg ? 2 : (root.turn >= 28 ? 3 : 2);
    int opp_pers = (root.turn >= 28 || exact_eg) ? 3 : 2;
    OrderList opp_first[3];
    Policy opp_active_pol[3];
    int n_opp = 0;
    for (int j = 0; j < max_opp_try; ++j) {
        MemState mo;
        OrderList om = FastV18(root, 2, opp_pols[j], mo).solve();
        bool dup = false;
        for (int k = 0; k < n_opp; ++k) if (opp_first[k].same_as(om)) { dup = true; break; }
        if (!dup) { opp_first[n_opp] = om; opp_active_pol[n_opp] = opp_pols[j]; ++n_opp; }
    }

    double scores[12]{};
    double w_opp0[12]{};
    int evaluated = 0;

    for (int i = 0; i < (int)cands.size(); ++i) {
        auto elapsed_ms = std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::steady_clock::now() - t_start).count();
        if (elapsed_ms >= 22 && i > 0) break;

        double min_w = 1e9, sum_w = 0.0;
        for (int j = 0; j < n_opp; ++j) {
            FastState sim = root;
            MemState m1 = cands[i].after_mem;
            MemState m2;
            sim.advance_turn(cands[i].first_orders, opp_first[j]);

            double w = 0.0;
            if (exact_eg) {
                for (int step = 1; step < horizon && sim.turn <= G.max_turns; ++step) {
                    const Policy& p1 = (step < cands[i].persist_turns) ? cands[i].cont_pol : base_pol;
                    const Policy& p2 = (step < opp_pers) ? opp_active_pol[j] : base_pol;
                    OrderList o1 = FastV18(sim, 1, p1, m1).solve();
                    OrderList o2 = FastV18(sim, 2, p2, m2).solve();
                    sim.advance_turn(o1, o2);
                }
                w = eval_win_prob(sim, true);
            } else {
                for (int step = 1; step <= horizon && sim.turn <= G.max_turns; ++step) {
                    const Policy& p1 = (step < cands[i].persist_turns) ? cands[i].cont_pol : base_pol;
                    const Policy& p2 = (step < opp_pers) ? opp_active_pol[j] : base_pol;
                    OrderList o1 = FastV18(sim, 1, p1, m1).solve();
                    OrderList o2 = FastV18(sim, 2, p2, m2).solve();
                    sim.advance_turn(o1, o2);
                    if (step == 5)  w += 0.25 * eval_win_prob(sim, false);
                    if (step == 10) w += 0.35 * eval_win_prob(sim, false);
                    if (step == 15) w += 0.40 * eval_win_prob(sim, false);
                }
            }
            if (j == 0) w_opp0[i] = w;
            min_w = std::min(min_w, w);
            sum_w += w;
        }
        double avg_w = sum_w / n_opp;
        scores[i] = exact_eg ? (0.70 * min_w + 0.30 * avg_w) : (0.58 * min_w + 0.42 * avg_w);
        evaluated = i + 1;
    }

    // TRUE 2-PLY ADAPTIVE COUNTER-RESPONSE VERIFICATION (Atomic, Zero-Leak, 33%-Faster):
    // Reuses w_opp0[idx] (= Turn-(t+1) Base reaction) for free and tests opponent's Turn-(t+1)
    // Fortress + Breakthrough counter-reactions AFTER seeing our Turn-t fleets!
    // Commits atomically ONLY if all selected candidates finish, and compares strictly within the verified set.
    double margin = exact_eg ? 0.005 : 0.022;
    int best_idx = 0;

    int order[12];
    for (int i = 0; i < evaluated; ++i) order[i] = i;
    std::sort(order, order + evaluated, [&](int a, int b) { return scores[a] > scores[b]; });

    auto elapsed_1ply = std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now() - t_start).count();

    bool used_2ply = false;
    if (!exact_eg && root.turn >= 17 && evaluated >= 2 && elapsed_1ply < 17 &&
        (order[0] != 0 || scores[order[0]] - scores[order[1]] < 0.055)) {
        int verify_ids[3];
        int nv = 0;
        verify_ids[nv++] = 0; // Always include Base (0)
        for (int k = 0; k < evaluated && nv < 3; ++k) {
            int id = order[k];
            if (id == 0) continue;
            if (nv == 1 || (elapsed_1ply < 14 && scores[order[0]] - scores[id] < 0.032)) {
                verify_ids[nv++] = id;
            }
        }

        Policy react_pols[2];
        react_pols[0].fortress = true;
        react_pols[1].breakthrough = true;

        double v_scores[3]{};
        bool all_done = true;
        for (int vi = 0; vi < nv; ++vi) {
            auto el2 = std::chrono::duration_cast<std::chrono::milliseconds>(
                std::chrono::steady_clock::now() - t_start).count();
            if (el2 >= 23) { all_done = false; break; }
            int idx = verify_ids[vi];
            FastState s1 = root;
            s1.advance_turn(cands[idx].first_orders, opp_first[0]);
            double worst_r = w_opp0[idx]; // rj == Base is already exact from 1-ply!
            double sum_r = w_opp0[idx];
            for (int rj = 0; rj < 2; ++rj) {
                FastState sim = s1;
                MemState m1 = cands[idx].after_mem, m2;
                double w = 0.0;
                for (int step = 1; step <= horizon && sim.turn <= G.max_turns; ++step) {
                    const Policy& p1 = (step < cands[idx].persist_turns) ? cands[idx].cont_pol : base_pol;
                    const Policy& p2 = (step <= 2) ? react_pols[rj] : base_pol;
                    OrderList o1 = FastV18(sim, 1, p1, m1).solve();
                    OrderList o2 = FastV18(sim, 2, p2, m2).solve();
                    sim.advance_turn(o1, o2);
                    if (step == 5)  w += 0.25 * eval_win_prob(sim, false);
                    if (step == 10) w += 0.35 * eval_win_prob(sim, false);
                    if (step == 15) w += 0.40 * eval_win_prob(sim, false);
                }
                worst_r = std::min(worst_r, w);
                sum_r += w;
            }
            double r_sc = 0.60 * worst_r + 0.40 * (sum_r / 3.0);
            v_scores[vi] = 0.60 * scores[idx] + 0.40 * r_sc;
        }

        if (all_done) {
            used_2ply = true;
            double best_sc = v_scores[0];
            best_idx = 0;
            for (int vi = 1; vi < nv; ++vi) {
                if (v_scores[vi] > best_sc && v_scores[vi] > v_scores[0] + margin) {
                    best_sc = v_scores[vi];
                    best_idx = verify_ids[vi];
                }
            }
        }
    }

    if (!used_2ply) {
        double best_sc = scores[0];
        best_idx = 0;
        for (int i = 1; i < evaluated; ++i) {
            if (scores[i] > best_sc && scores[i] > scores[0] + margin) {
                best_sc = scores[i]; best_idx = i;
            }
        }
    }

    g_mem = cands[best_idx].after_mem;
    return cands[best_idx].first_orders;
}

} // namespace

std::vector<Order> decide(const State& s) {
    auto t_start = std::chrono::steady_clock::now();
    if (!G.initialized || G.N != (int)s.nodes.size() || s.turn == 1 || s.turn <= g_last_turn) {
        G.init(s);
        g_mem = MemState{};
    }
    g_last_turn = s.turn;

    FastState fs;
    fs.from_state(s);

    OrderList res = (s.turn == 1) ? decide_turn1_matrix(fs, t_start)
                                  : decide_search(fs, t_start);

    std::vector<Order> out;
    out.reserve(res.n);
    for (int i = 0; i < res.n; ++i) {
        out.push_back({res.arr[i].from, res.arr[i].to, res.arr[i].troops});
    }
    return out;
}
