#include "engine.hpp"
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <vector>

namespace {

constexpr int MAXN = 24;
constexpr int MAXH = 24;

// Cached static map geometry for the current turn (100% bit-exact with engine.hpp distance(), zero rollout copies)
struct MapGeom {
    int n = 0;
    std::array<std::array<int, MAXN>, MAXN> dist{};

    void init_from(const State& s) {
        n = (int)s.nodes.size();
        for (int i = 0; i < n; ++i) {
            dist[i][i] = 0;
            for (int j = i + 1; j < n; ++j) {
                int d = distance(s.nodes[i].x, s.nodes[i].y, s.nodes[j].x, s.nodes[j].y);
                dist[i][j] = d;
                dist[j][i] = d;
            }
        }
    }
};

thread_local MapGeom g_geom;

inline void fast_flip_into(const State& src, State& dst) {
    dst.turn = src.turn;
    dst.max_turns = src.max_turns;
    dst.nodes = src.nodes;
    dst.fleets = src.fleets;
    for (auto& p : dst.nodes) {
        if (p.owner) p.owner = 3 - p.owner;
    }
    for (auto& f : dst.fleets) {
        f.owner = 3 - f.owner;
    }
}

inline void fast_step_inplace(State& cur,
                              const std::vector<Order>& a,
                              const std::vector<Order>& b,
                              std::vector<Fleet>& scratch_moving) {
    const int n = (int)cur.nodes.size();
    auto dispatch = [&](const std::vector<Order>& orders, int owner) {
        const std::size_t lim = std::min<std::size_t>(orders.size(), 1000);
        for (std::size_t i = 0; i < lim; ++i) {
            const auto& o = orders[i];
            if (o.from < 0 || o.from >= n || o.to < 0 || o.to >= n) continue;
            if (cur.nodes[o.from].owner != owner) continue;
            if (o.from == o.to || o.troops <= 0 || o.troops > cur.nodes[o.from].troops) continue;
            cur.nodes[o.from].troops -= o.troops;
            cur.fleets.push_back(Fleet{owner, o.troops, o.from, o.to, g_geom.dist[o.from][o.to]});
        }
    };
    dispatch(a, 1);
    dispatch(b, 2);

    for (int i = 0; i < n; ++i) {
        if (cur.nodes[i].owner != 0) cur.nodes[i].troops += cur.nodes[i].growth;
    }

    std::array<std::array<int, 3>, MAXN> sums{};
    std::array<uint8_t, MAXN> part_mask{};
    scratch_moving.clear();

    for (std::size_t i = 0; i < cur.fleets.size(); ++i) {
        Fleet f = cur.fleets[i];
        --f.turns_left;
        if (f.turns_left == 0) {
            const int to = f.to;
            if ((part_mask[to] & 8u) == 0) {
                const auto& p = cur.nodes[to];
                sums[to][p.owner] = p.troops;
                part_mask[to] = (uint8_t)(8u | (1u << p.owner));
            }
            sums[to][f.owner] += f.troops;
            part_mask[to] |= (uint8_t)(1u << f.owner);
        } else {
            scratch_moving.push_back(f);
        }
    }

    for (int i = 0; i < n; ++i) {
        if ((part_mask[i] & 8u) == 0) continue;
        auto& p = cur.nodes[i];
        int owners[3];
        int ocnt = 0;
        for (int k = 0; k < 3; ++k) {
            if (part_mask[i] & (1u << k)) owners[ocnt++] = k;
        }
        for (int xi = 0; xi < ocnt; ++xi) {
            for (int yi = xi + 1; yi < ocnt; ++yi) {
                int x = owners[xi], y = owners[yi];
                bool swap_xy = (sums[i][x] != sums[i][y]) ? (sums[i][x] < sums[i][y]) : (x > y);
                if (swap_xy) std::swap(owners[xi], owners[yi]);
            }
        }
        const int top = sums[i][owners[0]];
        const int second = (ocnt > 1) ? sums[i][owners[1]] : 0;
        const bool tie = (ocnt > 1 && top == second);
        if (!tie) p.owner = owners[0];
        p.troops = tie ? 0 : (top - second);
    }

    cur.fleets.swap(scratch_moving);
    ++cur.turn;
}

// Cross-turn online opponent behavior tracker (reset cleanly at turn == 1)
struct OpponentProfile {
    int last_turn = 0;
    int zero_keep_obs = 0;
    int garrison_keep_obs = 0;
    int aggro_attack_obs = 0;

    void observe(const State& s) {
        if (s.turn <= 1 || s.turn <= last_turn) {
            zero_keep_obs = 0;
            garrison_keep_obs = 0;
            aggro_attack_obs = 0;
        }
        last_turn = s.turn;
        if (s.turn < 6) return;

        const int n = (int)s.nodes.size();
        for (int e = 0; e < n; ++e) {
            if (s.nodes[e].owner != 2) continue;
            int min_md = 99;
            for (int u = 0; u < n; ++u) {
                if (s.nodes[u].owner == 1) min_md = std::min(min_md, g_geom.dist[e][u]);
            }
            if (min_md >= 7) {
                if (s.nodes[e].troops <= s.nodes[e].growth) ++zero_keep_obs;
                else if (s.nodes[e].troops >= 3 * s.nodes[e].growth + 4) ++garrison_keep_obs;
            }
        }
        for (const auto& fl : s.fleets) {
            if (fl.owner == 2 && fl.to >= 0 && fl.to < n && s.nodes[fl.to].owner == 1) {
                int d_full = (fl.from >= 0 && fl.from < n) ? g_geom.dist[fl.from][fl.to] : fl.turns_left;
                if (fl.turns_left >= d_full - 1) ++aggro_attack_obs;
            }
        }
    }

    double tree_weight() const {
        int tot = zero_keep_obs + garrison_keep_obs;
        if (tot < 6) return 0.36;
        double ratio = (double)zero_keep_obs / (double)tot;
        return std::clamp(0.22 + 0.36 * ratio, 0.22, 0.56);
    }
};

thread_local OpponentProfile g_opp_profile;

struct NodeTimeline {
    std::array<int, MAXH + 1> owner{};
    std::array<int, MAXH + 1> troops{};
    int ntax1 = 0;
    int ntax2 = 0;
};

struct BotContext {
    int n = 0;
    int turn = 1;
    int max_turns = 200;
    int rem_steps = 200;
    int horizon = 22;
    std::array<Node, MAXN> nodes{};
    const std::array<std::array<int, MAXN>, MAXN>& dist = g_geom.dist;
    std::array<std::array<int, MAXH + 1>, MAXN> inc1{};
    std::array<std::array<int, MAXH + 1>, MAXN> inc2{};

    void init(const State& s) {
        n = (int)s.nodes.size();
        turn = s.turn;
        max_turns = s.max_turns;
        rem_steps = std::max(0, max_turns - turn + 1);
        horizon = std::min(MAXH, rem_steps);
        for (int i = 0; i < n; ++i) {
            nodes[i] = s.nodes[i];
            inc1[i].fill(0);
            inc2[i].fill(0);
        }
        for (const auto& f : s.fleets) {
            if (f.turns_left >= 1 && f.turns_left <= MAXH && f.to >= 0 && f.to < n) {
                if (f.owner == 1) inc1[f.to][f.turns_left] += f.troops;
                else if (f.owner == 2) inc2[f.to][f.turns_left] += f.troops;
            }
        }
    }

    NodeTimeline simulate_node(int u, int start_troops,
                               const std::array<int, MAXH + 1>* add1 = nullptr,
                               const std::array<int, MAXH + 1>* add2 = nullptr) const {
        NodeTimeline tl;
        int cur_o = nodes[u].owner;
        int cur_t = start_troops;
        int g = nodes[u].growth;
        tl.owner[0] = cur_o;
        tl.troops[0] = cur_t;
        for (int k = 1; k <= horizon; ++k) {
            if (cur_o != 0) cur_t += g;
            int a1 = inc1[u][k] + (add1 ? (*add1)[k] : 0);
            int a2 = inc2[u][k] + (add2 ? (*add2)[k] : 0);
            if (a1 > 0 || a2 > 0) {
                int s0 = (cur_o == 0) ? cur_t : 0;
                int s1 = ((cur_o == 1) ? cur_t : 0) + a1;
                int s2 = ((cur_o == 2) ? cur_t : 0) + a2;
                int before_diff = s1 - s2;

                int top = s0, best_o = 0, second = 0;
                if (s1 > top) { second = top; top = s1; best_o = 1; }
                else if (s1 > second) { second = s1; }
                if (s2 > top) { second = top; top = s2; best_o = 2; }
                else if (s2 > second) { second = s2; }

                if (top == second) {
                    cur_t = 0;
                } else {
                    cur_o = best_o;
                    cur_t = top - second;
                }

                if (s0 > 0) {
                    int after_diff = (cur_o == 1 ? cur_t : 0) - (cur_o == 2 ? cur_t : 0);
                    int delta_change = after_diff - before_diff;
                    if (delta_change < 0) tl.ntax1 += -delta_change;
                    else if (delta_change > 0) tl.ntax2 += delta_change;
                }
            }
            tl.owner[k] = cur_o;
            tl.troops[k] = cur_t;
        }
        return tl;
    }

    int compute_hard_keep(int u, int cur_t) const {
        if (nodes[u].owner != 1 || horizon == 0) return 0;
        auto full_tl = simulate_node(u, cur_t);
        for (int k = 1; k <= horizon; ++k) {
            if (full_tl.owner[k] != 1) return cur_t + 1;
        }
        int lo = 0, hi = cur_t;
        while (lo < hi) {
            int mid = (lo + hi) / 2;
            auto tl = simulate_node(u, mid);
            bool ok = true;
            for (int k = 1; k <= horizon; ++k) {
                if (tl.owner[k] != 1) { ok = false; break; }
            }
            if (ok) hi = mid;
            else lo = mid + 1;
        }
        return lo;
    }

    int compute_enemy_hard_keep(int e) const {
        if (nodes[e].owner != 2 || horizon == 0) return 0;
        auto full_tl = simulate_node(e, nodes[e].troops);
        for (int k = 1; k <= horizon; ++k) {
            if (full_tl.owner[k] != 2) return nodes[e].troops + 1;
        }
        int lo = 0, hi = nodes[e].troops;
        while (lo < hi) {
            int mid = (lo + hi) / 2;
            auto tl = simulate_node(e, mid);
            bool ok = true;
            for (int k = 1; k <= horizon; ++k) {
                if (tl.owner[k] != 2) { ok = false; break; }
            }
            if (ok) hi = mid;
            else lo = mid + 1;
        }
        return lo;
    }
};

// ============================================================================
// DISTINCT ARCHETYPE ENGINE A: Zero-Garrison Dijkstra Tree Spearhead & Exact X+1
// ============================================================================
std::vector<Order> run_tree_spearhead(const State& s, bool safe_neutrals = false) {
    BotContext ctx;
    ctx.init(s);
    const int n = ctx.n;
    const int H = ctx.horizon;
    if (n == 0 || H <= 0) return {};

    int my_tot = 0, opp_tot = 0, pend1 = 0, pend2 = 0, proj_g1 = 0, proj_g2 = 0;
    std::array<int, MAXN> cur{};
    std::array<int, MAXN> avail{};
    std::array<std::array<int, MAXN>, MAXN> send_mat{};
    for (int i = 0; i < n; ++i) {
        send_mat[i].fill(0);
        cur[i] = ctx.nodes[i].troops;
        if (ctx.nodes[i].owner == 1) my_tot += cur[i];
        else if (ctx.nodes[i].owner == 2) opp_tot += cur[i];
        auto btl = ctx.simulate_node(i, cur[i]);
        pend1 += btl.ntax1;
        pend2 += btl.ntax2;
        if (btl.owner[H] == 1) proj_g1 += ctx.nodes[i].growth;
        else if (btl.owner[H] == 2) proj_g2 += ctx.nodes[i].growth;

        if (ctx.nodes[i].owner == 1) {
            int hk = ctx.compute_hard_keep(i, cur[i]);
            if (hk > cur[i]) {
                avail[i] = (btl.owner[1] == 2) ? cur[i] : 0;
            } else {
                avail[i] = cur[i] - hk;
            }
        }
    }
    for (const auto& f : s.fleets) {
        if (f.owner == 1) my_tot += f.troops;
        else if (f.owner == 2) opp_tot += f.troops;
    }
    int eff_c1 = my_tot - pend1;
    int eff_c2 = opp_tot - pend2;
    int spent_ntax = 0;

    auto emit = [&](int u, int v, int amt) {
        if (u == v || amt <= 0 || amt > cur[u] || ctx.nodes[u].owner != 1) return;
        cur[u] -= amt;
        send_mat[u][v] += amt;
        if (ctx.dist[u][v] <= H) ctx.inc1[v][ctx.dist[u][v]] += amt;
    };

    // 1. Exact X+1 Urgent Defense
    for (int v = 0; v < n; ++v) {
        auto tl = ctx.simulate_node(v, cur[v]);
        bool seen1 = (ctx.nodes[v].owner == 1);
        int loss_k = -1;
        for (int k = 1; k <= H; ++k) {
            if (tl.owner[k] == 1) seen1 = true;
            else if (seen1 && tl.owner[k] == 2) { loss_k = k; break; }
        }
        if (loss_k >= 2) {
            std::array<int, MAXN> srcs{};
            int scnt = 0;
            for (int u = 0; u < n; ++u) if (u != v && ctx.nodes[u].owner == 1 && avail[u] > 0 && ctx.dist[u][v] <= H) srcs[scnt++] = u;
            std::sort(srcs.begin(), srcs.begin() + scnt, [&](int a, int b) { return ctx.dist[a][v] < ctx.dist[b][v]; });
            std::array<int, MAXH + 1> add1{};
            add1.fill(0);
            std::array<std::pair<int, int>, MAXN> ch{};
            int ccnt = 0;
            bool saved = false;
            for (int idx = 0; idx < scnt; ++idx) {
                int u = srcs[idx], d = ctx.dist[u][v];
                auto chk = [&](int amt) {
                    add1[d] += amt;
                    auto t2 = ctx.simulate_node(v, cur[v], &add1);
                    add1[d] -= amt;
                    for (int k = std::max(d, loss_k); k <= H; ++k) if (t2.owner[k] != 1) return false;
                    return true;
                };
                if (chk(avail[u])) {
                    int lo = 1, hi = avail[u];
                    while (lo < hi) {
                        int mid = (lo + hi) / 2;
                        if (chk(mid)) hi = mid; else lo = mid + 1;
                    }
                    add1[d] += lo; ch[ccnt++] = {u, lo}; saved = true; break;
                } else {
                    add1[d] += avail[u]; ch[ccnt++] = {u, avail[u]};
                }
            }
            if (saved) {
                for (int idx = 0; idx < ccnt; ++idx) {
                    emit(ch[idx].first, v, ch[idx].second);
                    avail[ch[idx].first] -= ch[idx].second;
                }
            }
        }
    }

    // 2. Poaches, Fast Payback Neutrals & Spearhead Strikes
    std::array<bool, MAXN> used_t{};
    used_t.fill(false);
    for (int iter = 0; iter < n; ++iter) {
        int best_v = -1;
        int best_ntax = 0;
        double best_sc = 1.8;
        std::array<int, MAXN> best_alloc{};

        for (int v = 0; v < n; ++v) {
            if (used_t[v]) continue;
            auto btl = ctx.simulate_node(v, cur[v]);
            if (btl.owner[H] == 1) continue;

            std::array<int, MAXN> srcs{};
            int scnt = 0;
            for (int u = 0; u < n; ++u) if (u != v && ctx.nodes[u].owner == 1 && avail[u] > 0 && ctx.dist[u][v] <= H) srcs[scnt++] = u;
            if (scnt == 0) continue;
            std::sort(srcs.begin(), srcs.begin() + scnt, [&](int a, int b) { return ctx.dist[a][v] < ctx.dist[b][v]; });

            int min_ed = 99;
            for (int e = 0; e < n; ++e) if (ctx.nodes[e].owner == 2) min_ed = std::min(min_ed, ctx.dist[e][v]);

            int first_ec = -1;
            if (ctx.nodes[v].owner == 0) {
                for (int k = 1; k <= H; ++k) if (btl.owner[k] == 2) { first_ec = k; break; }
            }
            bool is_pure_n = (ctx.nodes[v].owner == 0 && first_ec == -1);

            std::array<int, MAXH + 1> add1{};
            add1.fill(0);
            int sup = 0;
            for (int r = 0; r < scnt; ++r) {
                int ur = srcs[r], dr = ctx.dist[ur][v];
                if (first_ec != -1 && dr <= first_ec) continue;
                sup += avail[ur];
                add1[dr] += avail[ur];
                if (r + 1 < scnt && ctx.dist[srcs[r + 1]][v] == dr) continue;
                if (is_pure_n && dr > min_ed) continue;

                if (safe_neutrals && is_pure_n) {
                    int n_tax = btl.troops[dr];
                    if (dr - ctx.dist[srcs[0]][v] >= 3 && eff_c1 < 350) continue;
                    if (std::min(eff_c1, eff_c2) < 480 && n_tax > 14 * ctx.nodes[v].growth + 4) continue;
                    double sm = (proj_g1 > proj_g2) ? 0.95 : (proj_g1 == proj_g2 ? 0.88 : 0.78);
                    if (ctx.turn >= 7 && n_tax > 2 * ctx.nodes[v].growth && (eff_c1 - spent_ntax - n_tax) < (int)(sm * eff_c2)) continue;
                }

                int e_reach = 0;
                int e_poach = 0;
                for (int e = 0; e < n; ++e) {
                    if (e != v && ctx.nodes[e].owner == 2) {
                        if (ctx.dist[e][v] < dr) {
                            e_reach += ctx.nodes[e].troops + (dr - ctx.dist[e][v]) * ctx.nodes[e].growth;
                        }
                        if (ctx.dist[e][v] <= dr + 2) {
                            e_poach += ctx.nodes[e].troops + 2 * ctx.nodes[e].growth;
                        }
                    }
                }
                int req_rem = 1;
                if (is_pure_n) {
                    if (safe_neutrals && min_ed <= dr + 2 && ctx.turn >= 4) {
                        req_rem = 1 + std::min(45, (2 * e_poach) / 3 + ctx.nodes[v].growth);
                    } else if (min_ed <= dr + 1 && ctx.turn >= 4) {
                        req_rem = 1 + std::min(35, e_reach / 2);
                    }
                } else {
                    req_rem = 1 + (int)(0.92 * e_reach);
                }

                auto ftl = ctx.simulate_node(v, cur[v], &add1);
                bool ok = (ftl.owner[dr] == 1 && ftl.troops[dr] >= req_rem);
                if (ok) for (int k = dr + 1; k <= H; ++k) if (ftl.owner[k] != 1) { ok = false; break; }
                if (!ok) continue;

                auto build = [&](int keep_t, std::array<int, MAXH + 1>& ta, std::array<int, MAXN>& al) {
                    ta.fill(0); al.fill(0);
                    int rt = keep_t;
                    for (int j = 0; j <= r && rt > 0; ++j) {
                        int u = srcs[j];
                        if (first_ec != -1 && ctx.dist[u][v] <= first_ec) continue;
                        int tk = std::min(avail[u], rt);
                        al[u] = tk; ta[ctx.dist[u][v]] += tk; rt -= tk;
                    }
                };
                int lo = 1, hi = sup;
                std::array<int, MAXH + 1> ta{};
                std::array<int, MAXN> al{};
                while (lo < hi) {
                    int mid = (lo + hi) / 2;
                    build(mid, ta, al);
                    auto mtl = ctx.simulate_node(v, cur[v], &ta);
                    bool mok = (mtl.owner[dr] == 1 && mtl.troops[dr] >= req_rem);
                    if (mok) for (int k = dr + 1; k <= H; ++k) if (mtl.owner[k] != 1) { mok = false; break; }
                    if (mok) hi = mid; else lo = mid + 1;
                }
                build(lo, ta, al);

                int rg = std::max(0, ctx.rem_steps - dr);
                double val = 0.0;
                if (is_pure_n) {
                    double heff = std::min((double)rg, safe_neutrals ? 27.0 : 32.0);
                    double npv = heff * ctx.nodes[v].growth - btl.troops[dr];
                    if (npv <= 1.0) continue;
                    val = npv * 10.0 / (lo + 1.2 * dr + 4.0);
                } else {
                    double heff = std::min((double)rg, 24.0);
                    val = (2.0 * heff * ctx.nodes[v].growth + (first_ec != -1 ? 25.0 : 0.0)) * 10.0 / (lo + 1.8 * dr + 6.0);
                }
                if (val > best_sc) {
                    best_sc = val;
                    best_v = v;
                    best_ntax = is_pure_n ? btl.troops[dr] : 0;
                    best_alloc = al;
                }
            }
        }
        if (best_v == -1) break;
        used_t[best_v] = true;
        spent_ntax += best_ntax;
        for (int u = 0; u < n; ++u) if (best_alloc[u] > 0) { emit(u, best_v, best_alloc[u]); avail[u] -= best_alloc[u]; }
    }

    // 3. Dijkstra Tree Streaming
    if (ctx.rem_steps > 2) {
        std::array<double, MAXN> d_enemy{};
        d_enemy.fill(1e9);
        std::array<NodeTimeline, MAXN> tls{};
        for (int i = 0; i < n; ++i) tls[i] = ctx.simulate_node(i, cur[i]);

        for (int u = 0; u < n; ++u) {
            for (int e = 0; e < n; ++e) {
                if (ctx.nodes[e].owner == 2 || tls[e].owner[H] == 2) {
                    d_enemy[u] = std::min(d_enemy[u], (double)ctx.dist[u][e] - 0.25 * ctx.nodes[e].growth);
                }
            }
        }
        for (int u = 0; u < n; ++u) {
            if (ctx.nodes[u].owner != 1 || avail[u] <= 0) continue;
            bool evac = (tls[u].owner[1] == 2);
            int bw = -1;
            double bsc = 1e9;
            for (int w = 0; w < n; ++w) {
                int duw = ctx.dist[u][w];
                if (w == u || duw > H || duw >= ctx.rem_steps) continue;
                if (!evac && (d_enemy[w] > d_enemy[u] - 1.2 || duw + d_enemy[w] > d_enemy[u] + 3.0)) continue;
                bool safe = (tls[w].owner[duw] == 1);
                for (int k = duw; k <= H && safe; ++k) if (tls[w].owner[k] != 1) safe = false;
                if (!safe) continue;
                double sc = evac ? (double)duw : (0.9 * duw + d_enemy[w]);
                if (sc < bsc) { bsc = sc; bw = w; }
            }
            if (bw != -1) { emit(u, bw, avail[u]); avail[u] = 0; }
        }
    }

    std::vector<Order> out;
    out.reserve(16);
    for (int i = 0; i < n; ++i)
        for (int j = 0; j < n; ++j)
            if (send_mat[i][j] > 0) out.push_back({i, j, send_mat[i][j]});
    return out;
}

// ============================================================================
// DISTINCT ARCHETYPE ENGINE B: Reaction-Cone Tactical, Synchronized Wave & Fork
// ============================================================================
struct PolicyConfig {
    double deter_scale = 1.0;
    double disc_r_override = -1.0;
    double open_r = 0.026;
    double breach_beta = 1.00;
    int t1_hold_reserve = 0;
    bool escort_contested_open = false;
    bool allow_open_equidist = false;
    bool use_open_scheduler = true;
    bool consolidate_only = false;
    bool force_pin_trap = false;
    bool fork_first = false;
    bool force_harvest_one = false;
    int skip_first_target = -1;
};

struct StrikePlan {
    int target = -1;
    int k_cap = -1;
    int send_now_troops = 0;
    int reserve_troops = 0;
    int ntax_cost = 0;
    double score = -1.0;
    std::array<int, MAXN> send_now{};
    std::array<int, MAXN> reserve_hold{};
};

struct ForkPlan {
    int v1 = -1, v2 = -1;
    int k1 = -1, k2 = -1;
    double score = -1.0;
    std::array<int, MAXN> send1{};
    std::array<int, MAXN> send2{};
    std::array<int, MAXN> hold{};
};

std::vector<Order> run_policy(const State& s, const PolicyConfig& cfg) {
    BotContext ctx;
    ctx.init(s);
    const int n = ctx.n;
    if (n == 0 || ctx.rem_steps <= 0) return {};

    std::array<std::array<int, MAXN>, MAXN> send_mat{};
    std::array<int, MAXN> cur_troops{};
    int my_total = 0, opp_total = 0;

    for (int i = 0; i < n; ++i) {
        send_mat[i].fill(0);
        cur_troops[i] = ctx.nodes[i].troops;
        if (ctx.nodes[i].owner == 1) my_total += ctx.nodes[i].troops;
        else if (ctx.nodes[i].owner == 2) opp_total += ctx.nodes[i].troops;
    }
    for (const auto& f : s.fleets) {
        if (f.owner == 1) my_total += f.troops;
        else if (f.owner == 2) opp_total += f.troops;
    }

    auto emit = [&](int from, int to, int troops) {
        if (from < 0 || from >= n || to < 0 || to >= n || from == to) return;
        if (ctx.nodes[from].owner != 1 || troops <= 0 || troops > cur_troops[from]) return;
        cur_troops[from] -= troops;
        send_mat[from][to] += troops;
        int d = ctx.dist[from][to];
        if (d <= ctx.horizon) {
            ctx.inc1[to][d] += troops;
        }
    };

    std::array<NodeTimeline, MAXN> base_tl{};
    std::array<int, MAXN> hard_keep{};
    std::array<int, MAXN> opp_hard_keep{};
    std::array<int, MAXN> opp_now_free{};

    int pending_ntax1 = 0, pending_ntax2 = 0;
    int proj_my_growth = 0, proj_opp_growth = 0;

    for (int i = 0; i < n; ++i) {
        base_tl[i] = ctx.simulate_node(i, cur_troops[i]);
        pending_ntax1 += base_tl[i].ntax1;
        pending_ntax2 += base_tl[i].ntax2;
        int h_end = ctx.horizon;
        if (base_tl[i].owner[h_end] == 1) proj_my_growth += ctx.nodes[i].growth;
        else if (base_tl[i].owner[h_end] == 2) proj_opp_growth += ctx.nodes[i].growth;

        if (ctx.nodes[i].owner == 1) {
            hard_keep[i] = ctx.compute_hard_keep(i, cur_troops[i]);
        } else if (ctx.nodes[i].owner == 2) {
            opp_hard_keep[i] = ctx.compute_enemy_hard_keep(i);
            opp_now_free[i] = (opp_hard_keep[i] > ctx.nodes[i].troops)
                                  ? 0
                                  : (ctx.nodes[i].troops - opp_hard_keep[i]);
        }
    }

    int eff_my_combat = my_total - pending_ntax1;
    int eff_opp_combat = opp_total - pending_ntax2;
    int min_army = std::min(eff_my_combat, eff_opp_combat);

    int front_dist = 99;
    for (int u = 0; u < n; ++u) {
        if (ctx.nodes[u].owner != 1) continue;
        for (int e = 0; e < n; ++e) {
            if (ctx.nodes[e].owner != 2) continue;
            front_dist = std::min(front_dist, ctx.dist[u][e]);
        }
    }

    double disc_r = 0.033;
    if (cfg.disc_r_override > 0.0) {
        disc_r = cfg.disc_r_override;
    } else if (ctx.turn <= 6 && front_dist >= 12) {
        disc_r = cfg.open_r;
    } else if (eff_my_combat > eff_opp_combat + 70 && proj_my_growth >= proj_opp_growth) {
        disc_r = 0.015;
    } else if (ctx.turn >= 45 && eff_my_combat >= eff_opp_combat + 20 && proj_my_growth >= proj_opp_growth) {
        disc_r = 0.018;
    }

    auto discounted_growth_turns = [&](int d_arr, double r_override = -1.0) -> double {
        double r = (r_override > 0.0) ? r_override : disc_r;
        int r_turns = std::max(0, ctx.rem_steps - d_arr);
        if (r_turns <= 0) return 0.0;
        double a = std::exp(-r * (double)d_arr);
        double b = std::exp(-r * (double)ctx.rem_steps);
        return (a - b) / r;
    };

    std::array<int, MAXN> opp_proj_dist{};
    std::array<int, MAXN> my_proj_dist{};
    opp_proj_dist.fill(99);
    my_proj_dist.fill(99);
    for (int v = 0; v < n; ++v) {
        for (int i = 0; i < n; ++i) {
            if (ctx.nodes[i].owner == 1 || base_tl[i].owner[std::min(ctx.horizon, 8)] == 1) {
                int extra = (ctx.nodes[i].owner == 1) ? 0 : 4;
                my_proj_dist[v] = std::min(my_proj_dist[v], ctx.dist[i][v] + extra);
            }
            if (ctx.nodes[i].owner == 2 || base_tl[i].owner[std::min(ctx.horizon, 8)] == 2) {
                int extra = (ctx.nodes[i].owner == 2) ? 0 : 4;
                opp_proj_dist[v] = std::min(opp_proj_dist[v], ctx.dist[i][v] + extra);
            }
        }
    }
    if (ctx.turn <= 10) {
        for (int z = 0; z < n; ++z) {
            if (ctx.nodes[z].owner != 0 || ctx.nodes[z].troops > 60) continue;
            int dm = 99, de = 99;
            for (int i = 0; i < n; ++i) {
                if (ctx.nodes[i].owner == 1) dm = std::min(dm, ctx.dist[i][z]);
                else if (ctx.nodes[i].owner == 2) de = std::min(de, ctx.dist[i][z]);
            }
            double roi_e = discounted_growth_turns(de, 0.028) * ctx.nodes[z].growth - ctx.nodes[z].troops;
            if (de <= 8 && de + 2 <= dm && roi_e > 12.0) {
                for (int v = 0; v < n; ++v) opp_proj_dist[v] = std::min(opp_proj_dist[v], de + 1 + ctx.dist[z][v]);
            }
            double roi_m = discounted_growth_turns(dm, 0.028) * ctx.nodes[z].growth - ctx.nodes[z].troops;
            if (dm <= 8 && dm + 2 <= de && roi_m > 12.0) {
                for (int v = 0; v < n; ++v) my_proj_dist[v] = std::min(my_proj_dist[v], dm + 1 + ctx.dist[z][v]);
            }
        }
    }

    std::array<int, MAXN> reserved{};
    reserved.fill(0);
    std::array<bool, MAXN> evacuate_now{};
    evacuate_now.fill(false);

    if (ctx.turn == 1 && cfg.t1_hold_reserve > 0) {
        for (int u = 0; u < n; ++u) {
            if (ctx.nodes[u].owner == 1) {
                reserved[u] = std::min(cur_troops[u], cfg.t1_hold_reserve);
            }
        }
    }

    // PHASE 1: URGENT DEFENSE
    struct DefTask { int v, loss_step, growth; };
    std::array<DefTask, MAXN> def_tasks{};
    int def_cnt = 0;
    for (int v = 0; v < n; ++v) {
        bool ever_ours = (ctx.nodes[v].owner == 1);
        int loss_step = -1;
        for (int k = 1; k <= ctx.horizon; ++k) {
            if (base_tl[v].owner[k] == 1) ever_ours = true;
            if (ever_ours && base_tl[v].owner[k] == 2) { loss_step = k; break; }
        }
        if (loss_step == 1 && ctx.nodes[v].owner == 1) {
            hard_keep[v] = 0;
            evacuate_now[v] = true;
        } else if (loss_step >= 2) {
            def_tasks[def_cnt++] = {v, loss_step, ctx.nodes[v].growth};
            if (ctx.nodes[v].owner == 1 && hard_keep[v] > cur_troops[v]) hard_keep[v] = cur_troops[v];
        }
    }
    std::sort(def_tasks.begin(), def_tasks.begin() + def_cnt, [](const DefTask& a, const DefTask& b) {
        if (a.growth != b.growth) return a.growth > b.growth;
        return a.loss_step < b.loss_step;
    });

    auto hard_free = [&](int u) -> int {
        if (ctx.nodes[u].owner != 1) return 0;
        int floor_k = std::min(cur_troops[u], hard_keep[u] + reserved[u]);
        return std::max(0, cur_troops[u] - floor_k);
    };

    for (int di = 0; di < def_cnt; ++di) {
        int v = def_tasks[di].v, L = def_tasks[di].loss_step;
        struct Helper { int u, d, sendable_today, future_extra; };
        std::array<Helper, MAXN> helpers{};
        int hcnt = 0;
        for (int u = 0; u < n; ++u) {
            if (u == v || ctx.nodes[u].owner != 1 || evacuate_now[u]) continue;
            int d = ctx.dist[u][v];
            if (d > ctx.horizon || d > L + 1) continue;
            int hf = hard_free(u);
            int mini_guard = 0;
            if (ctx.nodes[u].growth > ctx.nodes[v].growth) {
                for (int e = 0; e < n; ++e) {
                    if (ctx.nodes[e].owner == 2 && ctx.dist[e][u] <= 3) {
                        mini_guard = std::max(mini_guard, std::min(hf, std::max(0, opp_now_free[e] - ctx.dist[e][u] * ctx.nodes[u].growth)));
                    }
                }
            }
            int avail_u = std::max(0, hf - mini_guard);
            int slack = std::max(0, L - d);
            int fut = (d <= L) ? slack * ctx.nodes[u].growth : 0;
            if (avail_u + fut > 0) helpers[hcnt++] = {u, d, avail_u, fut};
        }
        std::sort(helpers.begin(), helpers.begin() + hcnt, [](const Helper& a, const Helper& b) { return a.d < b.d; });

        std::array<int, MAXH + 1> max_add{};
        max_add.fill(0);
        for (int hi = 0; hi < hcnt; ++hi) {
            int arr_step = (helpers[hi].d <= L) ? L : helpers[hi].d;
            if (arr_step <= ctx.horizon) max_add[arr_step] += helpers[hi].sendable_today + helpers[hi].future_extra;
        }
        auto max_tl = ctx.simulate_node(v, cur_troops[v], &max_add);
        bool strict_save = true;
        for (int k = L; k <= ctx.horizon; ++k) if (max_tl.owner[k] != 1) { strict_save = false; break; }
        bool can_save = strict_save;
        if (!strict_save) {
            can_save = true;
            for (int k = std::min(ctx.horizon, L + 1); k <= ctx.horizon; ++k) if (max_tl.owner[k] != 1) { can_save = false; break; }
        }
        if (!can_save) continue;

        int target_chk = strict_save ? L : std::min(ctx.horizon, L + 1);
        std::array<int, MAXH + 1> cur_add{};
        cur_add.fill(0);
        struct AllocH { int u, d, use_today; };
        std::array<AllocH, MAXN> chosen{};
        int ccnt = 0;
        bool done = false;
        for (int hi = 0; hi < hcnt; ++hi) {
            const auto& h = helpers[hi];
            if (!strict_save && h.d > L + 1) continue;
            if (strict_save && h.d > L) continue;
            int arr_step = (h.d <= L - 2) ? L : h.d;
            int cap_h = h.sendable_today + ((h.d <= L - 2) ? h.future_extra : 0);
            if (cap_h <= 0) continue;
            auto check_with = [&](int total_h) {
                cur_add[arr_step] += total_h;
                auto tl = ctx.simulate_node(v, cur_troops[v], &cur_add);
                cur_add[arr_step] -= total_h;
                for (int k = target_chk; k <= ctx.horizon; ++k) if (tl.owner[k] != 1) return false;
                return true;
            };
            if (check_with(cap_h)) {
                int lo = 1, hi_b = cap_h;
                while (lo < hi_b) {
                    int mid = (lo + hi_b) / 2;
                    if (check_with(mid)) hi_b = mid; else lo = mid + 1;
                }
                int future_part = (h.d <= L - 2) ? h.future_extra : 0;
                int today_need = std::max(0, lo - future_part);
                cur_add[arr_step] += lo;
                chosen[ccnt++] = {h.u, h.d, today_need};
                done = true;
                break;
            } else {
                cur_add[arr_step] += cap_h;
                chosen[ccnt++] = {h.u, h.d, h.sendable_today};
            }
        }
        if (done) {
            for (int ci = 0; ci < ccnt; ++ci) {
                if (chosen[ci].use_today <= 0) continue;
                if (chosen[ci].d >= L - 1) emit(chosen[ci].u, v, chosen[ci].use_today);
                else reserved[chosen[ci].u] += chosen[ci].use_today;
            }
            base_tl[v] = ctx.simulate_node(v, cur_troops[v]);
            if (ctx.nodes[v].owner == 1) hard_keep[v] = std::min(cur_troops[v], ctx.compute_hard_keep(v, cur_troops[v]));
        }
    }

    // PHASE 2: SOFT DETERRENCE KEEP
    std::array<int, MAXN> keep{};
    std::array<int, MAXN> avail{};
    if (cfg.deter_scale <= 1e-6) {
        for (int u = 0; u < n; ++u) {
            if (ctx.nodes[u].owner != 1) continue;
            if (evacuate_now[u]) { keep[u] = 0; avail[u] = cur_troops[u]; }
            else {
                keep[u] = std::min(cur_troops[u], hard_keep[u] + reserved[u]);
                avail[u] = std::max(0, cur_troops[u] - keep[u]);
            }
        }
    } else {
        std::array<double, MAXN> enemy_split{};
        for (int e = 0; e < n; ++e) {
            if (ctx.nodes[e].owner != 2) continue;
            double wsum = 0.0;
            for (int u = 0; u < n; ++u) {
                if (ctx.nodes[u].owner == 1 && !evacuate_now[u] && ctx.dist[e][u] <= 9) {
                    wsum += (double)(ctx.nodes[u].growth + 1) / (double)ctx.dist[e][u];
                }
            }
            enemy_split[e] = std::max(1.0, wsum);
        }

        for (int u = 0; u < n; ++u) {
            if (ctx.nodes[u].owner != 1) continue;
            if (evacuate_now[u]) { keep[u] = 0; avail[u] = cur_troops[u]; continue; }
            int floor_k = std::min(cur_troops[u], hard_keep[u] + reserved[u]);
            double worst_single = 0.0, sum_frac = 0.0;
            for (int e = 0; e < n; ++e) {
                if (ctx.nodes[e].owner != 2) continue;
                int d = ctx.dist[e][u];
                if (d > ctx.horizon || d > 8) continue;
                int cone_help = 0;
                for (int w = 0; w < n; ++w) {
                    if (w != u && ctx.nodes[w].owner == 1 && !evacuate_now[w] && ctx.dist[w][u] <= d - 1) {
                        int wf = std::max(0, cur_troops[w] - std::min(cur_troops[w], hard_keep[w] + reserved[w]));
                        cone_help += wf + (d - ctx.dist[w][u]) * ctx.nodes[w].growth;
                    }
                }
                int raw_need = std::max(0, opp_now_free[e] - d * ctx.nodes[u].growth - cone_help);
                int snipe_guard = (d <= 5) ? std::min(raw_need, 28) : std::min(raw_need, 16);
                double w_u = (double)(ctx.nodes[u].growth + 1) / (double)d;
                double frac = std::min(1.0, 1.10 * w_u / enemy_split[e]);
                double w_need = std::max((double)snipe_guard, raw_need * frac);
                worst_single = std::max(worst_single, w_need);
                sum_frac += raw_need * (w_u / enemy_split[e]);
            }
            int deter = (int)std::ceil(cfg.deter_scale * std::max(worst_single, 0.70 * sum_frac));
            if (ctx.turn <= 8 && front_dist >= 11) deter = 0;
            keep[u] = std::min(cur_troops[u], std::max(floor_k, deter));
            avail[u] = std::max(0, cur_troops[u] - keep[u]);
        }
    }

    auto enemy_unpinned_reach = [&](int v, int k) -> int {
        int sum = 0;
        for (int e = 0; e < n; ++e) {
            if (e == v) continue;
            int d = ctx.dist[e][v];
            int t_launch = k - d;
            if (t_launch < 1) continue;
            int idx = std::min(ctx.horizon, t_launch);
            if (base_tl[e].owner[idx] == 2) {
                bool safe_later = true;
                int min_after = base_tl[e].troops[idx];
                for (int t2 = idx + 1; t2 <= ctx.horizon; ++t2) {
                    if (base_tl[e].owner[t2] != 2) { safe_later = false; break; }
                    min_after = std::min(min_after, base_tl[e].troops[t2]);
                }
                if (safe_later) sum += std::max(0, std::min(base_tl[e].troops[idx], min_after));
            }
        }
        return sum;
    };

    std::array<bool, MAXN> targeted{};
    targeted.fill(false);
    if (cfg.skip_first_target >= 0 && cfg.skip_first_target < n) {
        targeted[cfg.skip_first_target] = true;
    }
    int spent_ntax_this_turn = 0;

    // PHASE 3A: SURGICAL POACH OF ENEMY-CLEARING NEUTRALS (Up to first_ecap + 3!)
    for (int v = 0; v < n; ++v) {
        if (targeted[v] || ctx.nodes[v].owner != 0) continue;
        int first_ecap = -1;
        for (int k = 1; k <= ctx.horizon; ++k) if (base_tl[v].owner[k] == 2) { first_ecap = k; break; }
        if (first_ecap == -1) continue;

        std::array<int, MAXN> srcs{};
        int scnt = 0;
        for (int u = 0; u < n; ++u) if (ctx.nodes[u].owner == 1 && avail[u] > 0 && ctx.dist[u][v] <= ctx.horizon) srcs[scnt++] = u;
        if (scnt == 0) continue;
        std::sort(srcs.begin(), srcs.begin() + scnt, [&](int a, int b) { return ctx.dist[a][v] < ctx.dist[b][v]; });

        for (int K = first_ecap + 1; K <= std::min(ctx.horizon, first_ecap + 3); ++K) {
            int sup = 0; bool has_now = false;
            for (int si = 0; si < scnt; ++si) {
                int u = srcs[si], d = ctx.dist[u][v];
                if (d <= K) {
                    sup += avail[u];
                    if (d == K || (d == K - 1 && d >= first_ecap + 1)) has_now = true;
                }
            }
            if (sup <= 0 || (!has_now && K != first_ecap + 1)) continue;

            int e_before = enemy_unpinned_reach(v, K);
            int desired_rem = 1 + (int)std::ceil(cfg.breach_beta * e_before);
            if (desired_rem > 48 && eff_my_combat < eff_opp_combat) continue;

            auto build_poach = [&](int keep_total,
                                   std::array<int, MAXH + 1>& tmp_add,
                                   std::array<int, MAXN>& tmp_now,
                                   std::array<int, MAXN>& tmp_hold) {
                tmp_add.fill(0); tmp_now.fill(0); tmp_hold.fill(0);
                int rem_t = keep_total;
                for (int si = 0; si < scnt; ++si) {
                    int u = srcs[si], d = ctx.dist[u][v];
                    if (d > K || rem_t <= 0) continue;
                    int take = std::min(avail[u], rem_t);
                    if (d == K || (d == K - 1 && d >= first_ecap + 1)) { tmp_now[u] = take; tmp_add[d] += take; }
                    else { tmp_hold[u] = take; tmp_add[K] += take; }
                    rem_t -= take;
                }
            };

            std::array<int, MAXH + 1> tmp_add{};
            std::array<int, MAXN> tmp_now{}, tmp_hold{};
            build_poach(sup, tmp_add, tmp_now, tmp_hold);
            auto full_sim = ctx.simulate_node(v, cur_troops[v], &tmp_add);
            bool ok = (full_sim.owner[K] == 1 && full_sim.troops[K] >= desired_rem);
            if (ok) for (int k = K + 1; k <= ctx.horizon; ++k) if (full_sim.owner[k] != 1) { ok = false; break; }
            if (!ok) continue;

            int lo = 1, hi = sup;
            while (lo < hi) {
                int mid = (lo + hi) / 2;
                build_poach(mid, tmp_add, tmp_now, tmp_hold);
                auto tl = ctx.simulate_node(v, cur_troops[v], &tmp_add);
                bool m_ok = (tl.owner[K] == 1 && tl.troops[K] >= desired_rem);
                if (m_ok) for (int k = K + 1; k <= ctx.horizon; ++k) if (tl.owner[k] != 1) { m_ok = false; break; }
                if (m_ok) hi = mid; else lo = mid + 1;
            }
            if (lo > 30 + 10 * ctx.nodes[v].growth) continue;

            build_poach(lo, tmp_add, tmp_now, tmp_hold);
            targeted[v] = true;
            for (int u = 0; u < n; ++u) {
                if (tmp_now[u] > 0) { emit(u, v, tmp_now[u]); avail[u] -= tmp_now[u]; }
                if (tmp_hold[u] > 0) { reserved[u] += tmp_hold[u]; avail[u] -= tmp_hold[u]; }
            }
            base_tl[v] = ctx.simulate_node(v, cur_troops[v]);
            break;
        }
    }

    // Surgical Single-Neutral Harvest Candidate
    if (cfg.force_harvest_one && min_army >= 520 && ctx.turn >= 38 && ctx.rem_steps >= 45) {
        int best_z = -1, best_u = -1, best_need = 0;
        double best_profit = 12.0;
        for (int z = 0; z < n; ++z) {
            if (targeted[z] || ctx.nodes[z].owner != 0 || base_tl[z].owner[ctx.horizon] != 0) continue;
            bool already_flying = false;
            for (int k = 1; k <= ctx.horizon; ++k) if (ctx.inc1[z][k] > 0 || ctx.inc2[z][k] > 0) already_flying = true;
            if (already_flying) continue;

            int min_ed = 99;
            for (int e = 0; e < n; ++e) if (ctx.nodes[e].owner == 2) min_ed = std::min(min_ed, ctx.dist[e][z]);

            for (int u = 0; u < n; ++u) {
                if (ctx.nodes[u].owner != 1 || evacuate_now[u]) continue;
                int d = ctx.dist[u][z];
                if (d > ctx.horizon || d > 11 || min_ed < d) continue;
                int escort = (min_ed <= d + 1) ? std::min(40, min_army / 12) : 0;
                int need = ctx.nodes[z].troops + 1 + escort;
                int safe_spare = cur_troops[u] - std::max(hard_keep[u] + reserved[u], (int)(0.78 * keep[u]));
                if (need > safe_spare) continue;

                double net_turn200 = (double)(ctx.rem_steps - d - 12) * ctx.nodes[z].growth - ctx.nodes[z].troops;
                if (net_turn200 > best_profit) {
                    best_profit = net_turn200;
                    best_z = z;
                    best_u = u;
                    best_need = need;
                }
            }
        }
        if (best_z != -1) {
            targeted[best_z] = true;
            emit(best_u, best_z, best_need);
            avail[best_u] = std::max(0, avail[best_u] - best_need);
            spent_ntax_this_turn += ctx.nodes[best_z].troops;
            base_tl[best_z] = ctx.simulate_node(best_z, cur_troops[best_z]);
        }
    }

    // PHASE 3B: MULTI-TURN OPENING EXPANSION SCHEDULER
    int my_node_count = 0, primary_hub = -1;
    for (int u = 0; u < n; ++u) {
        if (ctx.nodes[u].owner == 1 && !evacuate_now[u]) {
            ++my_node_count;
            if (primary_hub == -1 || avail[u] > avail[primary_hub]) primary_hub = u;
        }
    }

    if (cfg.use_open_scheduler && !cfg.consolidate_only && ctx.turn <= 8 && my_node_count <= 3 &&
        primary_hub != -1 && avail[primary_hub] >= 8 && front_dist >= 9) {
        int hub = primary_hub, A0 = avail[hub], g_hub = ctx.nodes[hub].growth;
        const int max_delay = (ctx.turn == 1 && cfg.t1_hold_reserve > 0) ? 0 : 5;

        struct OpenCand { int v, d, cost, g; double score_est; };
        std::vector<OpenCand> cands;
        for (int v = 0; v < n; ++v) {
            if (v == hub || targeted[v] || ctx.nodes[v].owner != 0) continue;
            bool in_fl = false;
            for (int k = 1; k <= ctx.horizon; ++k) if (ctx.inc1[v][k] > 0 || ctx.inc2[v][k] > 0) { in_fl = true; break; }
            if (in_fl) continue;

            int d = ctx.dist[hub][v];
            if (d > 15 || d > ctx.horizon) continue;
            int min_ed = 99;
            for (int e = 0; e < n; ++e) if (ctx.nodes[e].owner == 2) min_ed = std::min(min_ed, ctx.dist[e][v]);
            if (min_ed < d) continue;
            if (min_ed == d) {
                if (!cfg.allow_open_equidist && ctx.nodes[v].troops >= 8) continue;
                if (cfg.allow_open_equidist && ctx.nodes[v].troops > 6 * ctx.nodes[v].growth) continue;
            }
            if (ctx.turn == 1 && cfg.t1_hold_reserve > 0 && min_ed <= d + 2 && ctx.nodes[v].troops >= 18) continue;
            if (opp_proj_dist[v] + 2 <= d && opp_proj_dist[v] < my_proj_dist[v]) continue;

            int escort = (cfg.escort_contested_open && min_ed <= d + 2 && ctx.nodes[v].troops >= 18) ? 14 : 0;
            int need = ctx.nodes[v].troops + 1 + escort;
            if (need > A0 + max_delay * g_hub) continue;

            double pv = discounted_growth_turns(d, cfg.open_r) * ctx.nodes[v].growth - ctx.nodes[v].troops - 0.35 * escort;
            if (min_ed == d) pv -= 6.0;
            if (opp_proj_dist[v] <= d + 1) pv -= 14.0;
            else if (opp_proj_dist[v] <= d + 3 && opp_proj_dist[v] < my_proj_dist[v] + 1) pv -= 7.0;
            if (pv > 2.0) cands.push_back({v, d, need, ctx.nodes[v].growth, pv / (need + 4.0)});
        }

        std::sort(cands.begin(), cands.end(), [](const OpenCand& a, const OpenCand& b) { return a.score_est > b.score_est; });
        if ((int)cands.size() > 11) cands.resize(11);
        std::sort(cands.begin(), cands.end(), [](const OpenCand& a, const OpenCand& b) {
            if (a.g != b.g) return a.g > b.g;
            return a.d < b.d;
        });
        int M = (int)cands.size();

        double best_sched_val = 0.0;
        uint32_t best_mask = 0;
        std::array<int, 12> best_delays{};

        uint32_t total_masks = 1u << M;
        for (uint32_t mask = 1; mask < total_masks; ++mask) {
            int sum_cost = 0;
            for (int i = 0; i < M; ++i) if (mask & (1u << i)) sum_cost += cands[i].cost;
            if (sum_cost > A0 + max_delay * g_hub) continue;

            int spent_so_far = 0;
            bool ok = true;
            double tot_val = 0.0;
            std::array<int, 12> delays{};
            for (int i = 0; i < M; ++i) {
                if (!(mask & (1u << i))) continue;
                spent_so_far += cands[i].cost;
                int req_delay = (spent_so_far > A0) ? ((spent_so_far - A0 + g_hub - 1) / g_hub) : 0;
                if (req_delay > max_delay || cands[i].d + req_delay > ctx.horizon) { ok = false; break; }
                delays[i] = req_delay;

                double pv_delayed = discounted_growth_turns(cands[i].d + req_delay, cfg.open_r) * cands[i].g
                                    - ctx.nodes[cands[i].v].troops;
                if (opp_proj_dist[cands[i].v] <= cands[i].d + req_delay + 1) pv_delayed -= 14.0;
                if (pv_delayed <= 1.0) { ok = false; break; }
                tot_val += pv_delayed;
            }
            if (ok && tot_val > best_sched_val) {
                best_sched_val = tot_val;
                best_mask = mask;
                best_delays = delays;
            }
        }

        if (best_mask != 0) {
            bool has_future = false;
            for (int i = 0; i < M; ++i) {
                if (!(best_mask & (1u << i))) continue;
                if (best_delays[i] == 0) {
                    int v = cands[i].v, cst = cands[i].cost;
                    if (cst <= avail[hub]) {
                        targeted[v] = true;
                        emit(hub, v, cst);
                        avail[hub] -= cst;
                        spent_ntax_this_turn += ctx.nodes[v].troops;
                        base_tl[v] = ctx.simulate_node(v, cur_troops[v]);
                    }
                } else {
                    has_future = true;
                }
            }
            if (has_future && avail[hub] > 0) {
                reserved[hub] += avail[hub];
                avail[hub] = 0;
            }
        }
    }

    int attractive_safe_neutral_g = 0;
    for (int z = 0; z < n; ++z) {
        if (ctx.nodes[z].owner == 0 && base_tl[z].owner[ctx.horizon] == 0) {
            int md = 99, ed = 99;
            for (int u = 0; u < n; ++u) {
                if (ctx.nodes[u].owner == 1) md = std::min(md, ctx.dist[u][z]);
                else if (ctx.nodes[u].owner == 2) ed = std::min(ed, ctx.dist[u][z]);
            }
            if (md < ed && opp_proj_dist[z] >= md + 1) {
                double pv = discounted_growth_turns(md, 0.033) * ctx.nodes[z].growth - ctx.nodes[z].troops;
                if (pv > 4.0) attractive_safe_neutral_g += ctx.nodes[z].growth;
            }
        }
    }

    bool winning_big = (eff_my_combat > eff_opp_combat * 1.18 + 50 && proj_my_growth >= proj_opp_growth);
    bool trailing_score = (eff_my_combat + ctx.rem_steps * (proj_my_growth - proj_opp_growth) < eff_opp_combat &&
                           attractive_safe_neutral_g == 0 && ctx.turn > 20);

    auto execute_fork_overload = [&]() {
        if (cfg.consolidate_only) return;
        int tot_avail = 0;
        for (int u = 0; u < n; ++u) if (ctx.nodes[u].owner == 1) tot_avail += avail[u];
        if (tot_avail < 20 || ctx.rem_steps < 3) return;

        std::array<int, MAXN> e_targs{};
        int etcnt = 0;
        for (int v = 0; v < n; ++v) {
            if (!targeted[v] && ctx.nodes[v].owner == 2 && base_tl[v].owner[ctx.horizon] == 2) {
                int min_md = 99;
                for (int u = 0; u < n; ++u) if (ctx.nodes[u].owner == 1 && avail[u] > 0) min_md = std::min(min_md, ctx.dist[u][v]);
                if (min_md <= std::min(7, ctx.horizon)) e_targs[etcnt++] = v;
            }
        }

        ForkPlan best_fork;
        for (int i1 = 0; i1 < etcnt; ++i1) {
            for (int i2 = i1 + 1; i2 < etcnt; ++i2) {
                int v1 = e_targs[i1], v2 = e_targs[i2];
                std::array<int, MAXN> ks1{}, ks2{};
                int n1k = 0, n2k = 0;
                for (int u = 0; u < n; ++u) {
                    if (ctx.nodes[u].owner != 1 || avail[u] < 8) continue;
                    int d1 = ctx.dist[u][v1], d2 = ctx.dist[u][v2];
                    if (d1 <= std::min(7, ctx.horizon)) {
                        bool seen = false;
                        for (int j = 0; j < n1k; ++j) if (ks1[j] == d1) seen = true;
                        if (!seen) ks1[n1k++] = d1;
                    }
                    if (d2 <= std::min(7, ctx.horizon)) {
                        bool seen = false;
                        for (int j = 0; j < n2k; ++j) if (ks2[j] == d2) seen = true;
                        if (!seen) ks2[n2k++] = d2;
                    }
                }
                std::sort(ks1.begin(), ks1.begin() + n1k);
                std::sort(ks2.begin(), ks2.begin() + n2k);

                for (int a1 = 0; a1 < n1k; ++a1) {
                    for (int a2 = 0; a2 < n2k; ++a2) {
                        int K1 = ks1[a1], K2 = ks2[a2];
                        int G1 = base_tl[v1].troops[K1], G2 = base_tl[v2].troops[K2];
                        int E_only1 = 0, E_only2 = 0, E_both = 0;
                        for (int e = 0; e < n; ++e) {
                            if (e == v1 || e == v2) continue;
                            int t1 = K1 - ctx.dist[e][v1], t2 = K2 - ctx.dist[e][v2];
                            bool r1 = (t1 >= 1 && base_tl[e].owner[std::min(ctx.horizon, t1)] == 2);
                            bool r2 = (t2 >= 1 && base_tl[e].owner[std::min(ctx.horizon, t2)] == 2);
                            if (!r1 && !r2) continue;
                            int amt1 = r1 ? base_tl[e].troops[std::min(ctx.horizon, t1)] : 0;
                            int amt2 = r2 ? base_tl[e].troops[std::min(ctx.horizon, t2)] : 0;
                            if (r1 && r2) E_both += std::max(amt1, amt2);
                            else if (r1) E_only1 += amt1;
                            else E_only2 += amt2;
                        }

                        int req1 = G1 + (int)std::ceil(cfg.breach_beta * (E_only1 + E_both / 2)) + 2;
                        int req2 = G2 + (int)std::ceil(cfg.breach_beta * (E_only2 + (E_both - E_both / 2))) + 2;
                        if (req1 + req2 > tot_avail) continue;

                        std::array<int, MAXN> rem_a = avail, s1{}, s2{}, hld{};
                        s1.fill(0); s2.fill(0); hld.fill(0);
                        auto fill_target = [&](int vt, int Kt, int req, std::array<int, MAXN>& st) -> bool {
                            int got = 0;
                            std::array<int, MAXN> us{};
                            int ucnt = 0;
                            for (int u = 0; u < n; ++u) if (ctx.nodes[u].owner == 1 && rem_a[u] > 0 && ctx.dist[u][vt] <= Kt) us[ucnt++] = u;
                            std::sort(us.begin(), us.begin() + ucnt, [&](int a, int b) { return ctx.dist[a][vt] < ctx.dist[b][vt]; });
                            for (int ui = 0; ui < ucnt; ++ui) {
                                int u = us[ui];
                                int take = std::min(rem_a[u], req - got);
                                if (take <= 0) break;
                                rem_a[u] -= take; got += take;
                                if (ctx.dist[u][vt] >= Kt - 1) st[u] += take;
                                else hld[u] += take;
                            }
                            return got >= req;
                        };
                        if (!fill_target(v1, K1, req1, s1) || !fill_target(v2, K2, req2, s2)) continue;
                        int launched_now = 0;
                        for (int u = 0; u < n; ++u) launched_now += s1[u] + s2[u];
                        if (launched_now == 0) continue;

                        double sc = ((ctx.nodes[v1].growth + ctx.nodes[v2].growth) * 30.0) / (req1 + req2 + 2.0 * (K1 + K2) + 10.0);
                        if (sc > best_fork.score) best_fork = {v1, v2, K1, K2, sc, s1, s2, hld};
                    }
                }
            }
        }
        if (best_fork.v1 != -1 && best_fork.score > 0.28) {
            targeted[best_fork.v1] = true; targeted[best_fork.v2] = true;
            for (int u = 0; u < n; ++u) {
                if (best_fork.send1[u] > 0) { emit(u, best_fork.v1, best_fork.send1[u]); avail[u] -= best_fork.send1[u]; }
                if (best_fork.send2[u] > 0) { emit(u, best_fork.v2, best_fork.send2[u]); avail[u] -= best_fork.send2[u]; }
                if (best_fork.hold[u] > 0) { reserved[u] += best_fork.hold[u]; avail[u] -= best_fork.hold[u]; }
            }
            base_tl[best_fork.v1] = ctx.simulate_node(best_fork.v1, cur_troops[best_fork.v1]);
            base_tl[best_fork.v2] = ctx.simulate_node(best_fork.v2, cur_troops[best_fork.v2]);
        }
    };

    if (cfg.fork_first) {
        execute_fork_overload();
    }

    if (cfg.force_pin_trap && ctx.rem_steps >= 5) {
        int best_u = -1, best_v = -1, best_amt = 0;
        double best_sc = -1.0;
        for (int u = 0; u < n; ++u) {
            if (ctx.nodes[u].owner != 1 || evacuate_now[u] || avail[u] < 24) continue;
            for (int v = 0; v < n; ++v) {
                if (targeted[v] || ctx.nodes[v].owner != 2) continue;
                int d = ctx.dist[u][v];
                if (d < 3 || d > 7 || d >= ctx.rem_steps || d > ctx.horizon) continue;
                int send_amt = base_tl[v].troops[d] + 3 + 2 * ctx.nodes[v].growth;
                if (send_amt <= avail[u] * 3 / 5 && send_amt >= 14) {
                    double sc = (double)(ctx.nodes[v].growth + 2) / (double)(send_amt + 2.5 * d);
                    if (sc > best_sc) { best_sc = sc; best_u = u; best_v = v; best_amt = send_amt; }
                }
            }
        }
        if (best_u != -1) {
            targeted[best_v] = true;
            emit(best_u, best_v, best_amt);
            avail[best_u] -= best_amt;
            reserved[best_u] += avail[best_u];
            avail[best_u] = 0;
            base_tl[best_v] = ctx.simulate_node(best_v, cur_troops[best_v]);
        }
    }

    // PHASE 4: SYNCHRONIZED MULTI-SOURCE STRIKE PLANNER
    for (int iter = 0; iter < n; ++iter) {
        int total_avail = 0;
        for (int u = 0; u < n; ++u) if (ctx.nodes[u].owner == 1) total_avail += avail[u];
        if (total_avail <= 0) break;

        StrikePlan best_plan;

        for (int v = 0; v < n; ++v) {
            if (targeted[v]) continue;
            base_tl[v] = ctx.simulate_node(v, cur_troops[v]);

            if (base_tl[v].owner[ctx.horizon] == 1) {
                bool seen_ours = (ctx.nodes[v].owner == 1), lost_later = false;
                for (int k = 1; k <= ctx.horizon; ++k) {
                    if (base_tl[v].owner[k] == 1) seen_ours = true;
                    else if (seen_ours) { lost_later = true; break; }
                }
                if (!lost_later) continue;
            }

            int first_ecap = -1;
            if (ctx.nodes[v].owner == 0) {
                for (int k = 1; k <= ctx.horizon; ++k) if (base_tl[v].owner[k] == 2) { first_ecap = k; break; }
            }
            bool is_pure_neutral = (ctx.nodes[v].owner == 0 && first_ecap == -1);
            bool is_ecap_neutral = (ctx.nodes[v].owner == 0 && first_ecap != -1);

            if (cfg.consolidate_only && is_pure_neutral) continue;

            std::array<int, MAXN> srcs{};
            int scnt = 0;
            for (int u = 0; u < n; ++u) {
                if (u != v && ctx.nodes[u].owner == 1 && avail[u] > 0 && ctx.dist[u][v] <= ctx.horizon) srcs[scnt++] = u;
            }
            if (scnt == 0) continue;
            std::sort(srcs.begin(), srcs.begin() + scnt, [&](int a, int b) {
                if (ctx.dist[a][v] != ctx.dist[b][v]) return ctx.dist[a][v] < ctx.dist[b][v];
                return avail[a] > avail[b];
            });

            int min_ed = 99;
            for (int e = 0; e < n; ++e) {
                if (e != v && (ctx.nodes[e].owner == 2 || base_tl[e].owner[std::min(ctx.horizon, 5)] == 2)) {
                    min_ed = std::min(min_ed, ctx.dist[e][v]);
                }
            }

            std::array<int, MAXN> cand_K{};
            int kcnt = 0;
            for (int si = 0; si < scnt; ++si) {
                int d = ctx.dist[srcs[si]][v];
                if (is_ecap_neutral && d <= first_ecap) continue;
                if (kcnt == 0 || cand_K[kcnt - 1] != d) cand_K[kcnt++] = d;
            }
            if (is_ecap_neutral) {
                for (int kp = first_ecap + 1; kp <= std::min(ctx.horizon, first_ecap + 2); ++kp) {
                    bool seen = false;
                    for (int j = 0; j < kcnt; ++j) if (cand_K[j] == kp) seen = true;
                    if (!seen) cand_K[kcnt++] = kp;
                }
                std::sort(cand_K.begin(), cand_K.begin() + kcnt);
            }

            for (int ki = 0; ki < kcnt; ++ki) {
                int K = cand_K[ki];
                if (K < 1 || K > ctx.horizon) continue;
                int rem_grow = std::max(0, ctx.rem_steps - K);
                if (rem_grow <= 0 && proj_my_growth > 0 && proj_opp_growth > 0) continue;

                if (is_pure_neutral && K > 9 && cfg.disc_r_override < 0.0) {
                    bool have_closer_owned = false;
                    for (int w = 0; w < n; ++w) {
                        if ((ctx.nodes[w].owner == 1 || base_tl[w].owner[std::min(ctx.horizon, 4)] == 1) && ctx.dist[w][v] <= K - 3) {
                            have_closer_owned = true; break;
                        }
                    }
                    if (have_closer_owned && eff_my_combat < 450) continue;
                }

                int cum_supply = 0;
                bool has_launch_today = false;
                for (int si = 0; si < scnt; ++si) {
                    int u = srcs[si], d = ctx.dist[u][v];
                    if (d <= K) {
                        cum_supply += avail[u];
                        if (d == K || (d == K - 1 && !is_pure_neutral && !(is_ecap_neutral && d <= first_ecap))) has_launch_today = true;
                    }
                }
                if (cum_supply <= 0 || (!has_launch_today && !(is_ecap_neutral && K == first_ecap + 1))) continue;

                int g_v = ctx.nodes[v].growth;
                int e_before = enemy_unpinned_reach(v, K);
                int e_soon = std::max(0, enemy_unpinned_reach(v, std::min(ctx.horizon, K + 2)) - e_before);
                int desired_rem = 1;
                int this_ntax = 0;

                if (is_pure_neutral) {
                    int n_tax = base_tl[v].troops[K];
                    this_ntax = n_tax;
                    if (rem_grow * g_v - n_tax <= 2) continue;
                    if (ctx.turn == 1 && cfg.t1_hold_reserve > 0 && min_ed <= K + 2 && n_tax >= 18) continue;

                    if (min_ed < K) {
                        if (e_before + e_soon >= std::max(6, n_tax / 2)) continue;
                        if (eff_my_combat < eff_opp_combat + n_tax + 40) continue;
                        desired_rem = 1 + e_before + e_soon / 2 + g_v;
                    } else if (min_ed == K) {
                        if (ctx.turn <= 4 && !cfg.allow_open_equidist && n_tax >= 8) continue;
                        int poach_threat = enemy_unpinned_reach(v, std::min(ctx.horizon, K + 2));
                        int my_cone_sup = 0;
                        for (int w = 0; w < n; ++w) if (ctx.nodes[w].owner == 1 && ctx.dist[w][v] <= 3) my_cone_sup += ctx.nodes[w].growth * 2;
                        if (poach_threat > my_cone_sup + g_v + 4) {
                            desired_rem = 1 + std::min(35, (poach_threat - my_cone_sup) / 2 + g_v);
                        }
                    } else if (min_ed <= K + 2 || opp_proj_dist[v] <= K + 1) {
                        int poach_threat = enemy_unpinned_reach(v, std::min(ctx.horizon, K + 2));
                        if (poach_threat >= g_v + 5 && ctx.turn >= 5) {
                            desired_rem = 1 + std::min(24, poach_threat / 3 + g_v);
                        } else if (cfg.escort_contested_open && ctx.turn <= 4 && min_ed <= K + 2 && n_tax >= 18) {
                            desired_rem = 15;
                        }
                    }

                    if (front_dist <= 11 || ctx.turn >= 7) {
                        int post_my_combat = eff_my_combat - spent_ntax_this_turn - n_tax;
                        double safety_mult = (proj_my_growth > proj_opp_growth) ? 0.96
                                           : (proj_my_growth == proj_opp_growth) ? 0.90
                                           : 0.80;
                        if (front_dist > 11) safety_mult -= 0.12;
                        if (n_tax > 2 * g_v && post_my_combat < (int)(safety_mult * eff_opp_combat)) continue;
                    }
                } else {
                    bool true_poach = (is_ecap_neutral && K >= first_ecap + 1 && K <= first_ecap + 3);
                    bool uninterceptable = (e_before == 0 && min_ed + 1 > K);
                    if (cfg.consolidate_only && !true_poach && !uninterceptable) continue;

                    if ((ctx.turn <= 9 || attractive_safe_neutral_g >= 4) && !true_poach && !uninterceptable && cfg.breach_beta >= 0.70) {
                        if (K > 6 || K > min_ed) continue;
                    }

                    if (uninterceptable) desired_rem = 1 + std::min(18, e_soon / 3);
                    else if (true_poach) desired_rem = 1 + (int)std::ceil(cfg.breach_beta * e_before);
                    else desired_rem = 2 + (int)std::ceil(cfg.breach_beta * e_before);
                }

                auto build_sync = [&](int keep_total,
                                      std::array<int, MAXH + 1>& tmp_add,
                                      std::array<int, MAXN>& tmp_now,
                                      std::array<int, MAXN>& tmp_hold) {
                    tmp_add.fill(0); tmp_now.fill(0); tmp_hold.fill(0);
                    int rem_t = keep_total;
                    for (int si = 0; si < scnt; ++si) {
                        int u = srcs[si], d = ctx.dist[u][v];
                        if (d > K || rem_t <= 0) continue;
                        int take = std::min(avail[u], rem_t);
                        if (take <= 0) continue;
                        bool launch_now = (d == K) || (d == K - 1 && !is_pure_neutral && !(is_ecap_neutral && d <= first_ecap));
                        if (launch_now) { tmp_now[u] = take; tmp_add[d] += take; }
                        else { tmp_hold[u] = take; tmp_add[K] += take; }
                        rem_t -= take;
                    }
                };

                std::array<int, MAXH + 1> tmp_add{};
                std::array<int, MAXN> tmp_now{}, tmp_hold{};
                build_sync(cum_supply, tmp_add, tmp_now, tmp_hold);
                auto full_sim = ctx.simulate_node(v, cur_troops[v], &tmp_add);
                bool ok = (full_sim.owner[K] == 1 && full_sim.troops[K] >= desired_rem);
                if (ok) for (int k = K + 1; k <= ctx.horizon; ++k) if (full_sim.owner[k] != 1) { ok = false; break; }
                if (!ok) continue;

                int lo = 1, hi = cum_supply;
                while (lo < hi) {
                    int mid = (lo + hi) / 2;
                    build_sync(mid, tmp_add, tmp_now, tmp_hold);
                    auto tl = ctx.simulate_node(v, cur_troops[v], &tmp_add);
                    bool m_ok = (tl.owner[K] == 1 && tl.troops[K] >= desired_rem);
                    if (m_ok) for (int k = K + 1; k <= ctx.horizon; ++k) if (tl.owner[k] != 1) { m_ok = false; break; }
                    if (m_ok) hi = mid; else lo = mid + 1;
                }

                build_sync(lo, tmp_add, tmp_now, tmp_hold);
                int sum_now = 0, sum_hold = 0;
                for (int u = 0; u < n; ++u) { sum_now += tmp_now[u]; sum_hold += tmp_hold[u]; }
                if (sum_now == 0 && !(is_ecap_neutral && K == first_ecap + 1 && sum_hold > 0)) continue;
                if (!is_pure_neutral && !is_ecap_neutral && sum_now > 0 && sum_hold > 0 && K >= 6 && sum_now * 4 < lo) continue;

                int cost_troops = lo;
                double score = -1.0;
                if (is_pure_neutral) {
                    int n_tax = base_tl[v].troops[K];
                    double npv = discounted_growth_turns(K) * g_v - n_tax;
                    if (npv <= 1.0) continue;
                    int in_flight_already = 0;
                    for (int k = 1; k <= ctx.horizon; ++k) in_flight_already += ctx.inc1[v][k];
                    double denom = n_tax + 0.25 * std::max(0, cost_troops - n_tax) + 0.85 * K + 4.0;
                    score = (npv / denom) * 100.0;
                    if (min_ed > K + 2 && opp_proj_dist[v] > K + 2) score *= 1.15;
                    if (in_flight_already > 0) score *= 1.80;
                } else {
                    bool true_poach = (is_ecap_neutral && K >= first_ecap + 1 && K <= first_ecap + 3);
                    bool uninterceptable = (e_before == 0 && min_ed + 1 > K);
                    int safe_turns = std::max(1, std::min(rem_grow, min_ed + 1 - K));
                    double eff_pv = (uninterceptable && e_soon > desired_rem + safe_turns * g_v)
                                        ? (double)safe_turns
                                        : std::min(discounted_growth_turns(K, 0.022), 25.0);
                    double swing = 2.0 * eff_pv * g_v + (true_poach ? 32.0 : 0.0);
                    double denom = cost_troops + 2.0 * K + 8.0;
                    score = (swing / denom) * 90.0;
                    if (true_poach) score *= 1.75;
                    if (uninterceptable) score *= 1.35;
                    if (winning_big || trailing_score) score *= 1.40;
                    else if (attractive_safe_neutral_g > 0 && !true_poach && !uninterceptable) score *= 0.50;
                }

                if (score > best_plan.score) {
                    best_plan = {v, K, sum_now, sum_hold, this_ntax, score, tmp_now, tmp_hold};
                }
                if (is_pure_neutral && desired_rem == 1) break;
            }
        }

        if (best_plan.target == -1 || best_plan.score < 2.5) break;

        int v = best_plan.target;
        targeted[v] = true;
        spent_ntax_this_turn += best_plan.ntax_cost;
        for (int u = 0; u < n; ++u) {
            if (best_plan.send_now[u] > 0) { emit(u, v, best_plan.send_now[u]); avail[u] -= best_plan.send_now[u]; }
            if (best_plan.reserve_hold[u] > 0) { reserved[u] += best_plan.reserve_hold[u]; avail[u] -= best_plan.reserve_hold[u]; }
        }
        base_tl[v] = ctx.simulate_node(v, cur_troops[v]);
    }

    if (!cfg.fork_first) {
        execute_fork_overload();
    }

    // PHASE 4D: LARGE-ARMY STALEMATE BACKYARD HARVESTER
    if (!cfg.consolidate_only && min_army >= 520 && ctx.turn >= 38 && ctx.rem_steps >= 45) {
        int best_z = -1, best_u = -1, best_need = 0;
        double best_profit = 12.0;
        for (int z = 0; z < n; ++z) {
            if (targeted[z] || ctx.nodes[z].owner != 0 || base_tl[z].owner[ctx.horizon] != 0) continue;
            bool already_flying = false;
            for (int k = 1; k <= ctx.horizon; ++k) if (ctx.inc1[z][k] > 0 || ctx.inc2[z][k] > 0) already_flying = true;
            if (already_flying) continue;

            int min_ed = 99;
            for (int e = 0; e < n; ++e) if (ctx.nodes[e].owner == 2) min_ed = std::min(min_ed, ctx.dist[e][z]);

            for (int u = 0; u < n; ++u) {
                if (ctx.nodes[u].owner != 1 || evacuate_now[u]) continue;
                int d = ctx.dist[u][z];
                if (d > ctx.horizon || d > 11 || min_ed < d) continue;
                int escort = (min_ed <= d + 1) ? 35 : 0;
                int need = ctx.nodes[z].troops + 1 + escort;
                int safe_spare = cur_troops[u] - std::max(hard_keep[u] + reserved[u], (int)(0.82 * keep[u]));
                if (need > safe_spare) continue;

                double net_turn200 = (double)(ctx.rem_steps - d - 12) * ctx.nodes[z].growth - ctx.nodes[z].troops;
                if (net_turn200 > best_profit) {
                    best_profit = net_turn200;
                    best_z = z;
                    best_u = u;
                    best_need = need;
                }
            }
        }
        if (best_z != -1) {
            targeted[best_z] = true;
            emit(best_u, best_z, best_need);
            avail[best_u] = std::max(0, avail[best_u] - best_need);
            base_tl[best_z] = ctx.simulate_node(best_z, cur_troops[best_z]);
        }
    }

    // PHASE 4C: PIN-AND-RESERVE STALEMATE BREAKER
    if (!cfg.consolidate_only && trailing_score && ctx.rem_steps >= 4) {
        int best_u = -1, best_v = -1, best_amt = 0;
        double best_sc = -1.0;
        for (int u = 0; u < n; ++u) {
            if (ctx.nodes[u].owner != 1 || evacuate_now[u] || avail[u] < 30) continue;
            for (int v = 0; v < n; ++v) {
                if (targeted[v] || ctx.nodes[v].owner != 2) continue;
                int d = ctx.dist[u][v];
                if (d < 3 || d > 7 || d >= ctx.rem_steps || d > ctx.horizon) continue;
                int send_amt = base_tl[v].troops[d] + 4 + 2 * ctx.nodes[v].growth;
                if (send_amt <= avail[u] * 3 / 5 && send_amt >= 18) {
                    double sc = (double)(ctx.nodes[v].growth + 2) / (double)(send_amt + 3 * d);
                    if (sc > best_sc) { best_sc = sc; best_u = u; best_v = v; best_amt = send_amt; }
                }
            }
        }
        if (best_u != -1) {
            targeted[best_v] = true;
            emit(best_u, best_v, best_amt);
            avail[best_u] -= best_amt;
            reserved[best_u] += avail[best_u];
            avail[best_u] = 0;
            base_tl[best_v] = ctx.simulate_node(best_v, cur_troops[best_v]);
        }
    }

    // PHASE 5: EVACUATION & GEODESIC STREAMING
    for (int u = 0; u < n; ++u) {
        if (ctx.nodes[u].owner != 1 || !evacuate_now[u] || cur_troops[u] <= 0) continue;
        int best_w = -1, best_d = 999;
        for (int w = 0; w < n; ++w) {
            if (w == u) continue;
            int d = ctx.dist[u][w];
            if (d > ctx.horizon || d >= ctx.rem_steps) continue;
            bool safe_w = (base_tl[w].owner[d] == 1);
            for (int k = d + 1; k <= ctx.horizon && safe_w; ++k) if (base_tl[w].owner[k] != 1) safe_w = false;
            if (safe_w && d < best_d) { best_d = d; best_w = w; }
        }
        if (best_w != -1) { emit(u, best_w, cur_troops[u]); avail[u] = 0; }
    }

    const bool hold_home_for_opening = (ctx.turn <= 3 && my_node_count == 1 && front_dist >= 13 && attractive_safe_neutral_g >= 4);
    if (ctx.rem_steps > 3 && !hold_home_for_opening) {
        std::array<double, MAXN> front_pot{};
        bool has_targets = false;
        for (int i = 0; i < n; ++i) if (base_tl[i].owner[ctx.horizon] != 1) has_targets = true;
        if (has_targets) {
            for (int u = 0; u < n; ++u) {
                std::array<double, MAXN> dists{};
                int dcnt = 0;
                for (int t = 0; t < n; ++t) {
                    if (t == u || base_tl[t].owner[ctx.horizon] == 1) continue;
                    if (base_tl[t].owner[ctx.horizon] == 2 || ctx.nodes[t].owner == 2) {
                        dists[dcnt++] = (double)ctx.dist[u][t] - 0.30 * ctx.nodes[t].growth;
                    } else if (ctx.nodes[t].owner == 0) {
                        double pv = discounted_growth_turns(ctx.dist[u][t], 0.033) * ctx.nodes[t].growth - ctx.nodes[t].troops;
                        if (pv > 5.0 && opp_proj_dist[t] >= ctx.dist[u][t]) {
                            dists[dcnt++] = (double)ctx.dist[u][t] + 0.25 * (ctx.nodes[t].troops / std::max(1, ctx.nodes[t].growth));
                        }
                    }
                }
                if (dcnt == 0) {
                    for (int t = 0; t < n; ++t) if (t != u && base_tl[t].owner[ctx.horizon] != 1) dists[dcnt++] = (double)ctx.dist[u][t];
                }
                if (dcnt == 0) front_pot[u] = 1e9;
                else {
                    std::sort(dists.begin(), dists.begin() + dcnt);
                    front_pot[u] = (dcnt >= 2) ? (0.65 * dists[0] + 0.35 * dists[1]) : dists[0];
                }
            }

            std::array<int, MAXN> hub_mass{};
            for (int w = 0; w < n; ++w) {
                hub_mass[w] = (ctx.nodes[w].owner == 1) ? cur_troops[w] : 0;
                for (int k = 1; k <= ctx.horizon; ++k) hub_mass[w] += ctx.inc1[w][k];
            }

            for (int u = 0; u < n; ++u) {
                if (ctx.nodes[u].owner != 1 || evacuate_now[u] || avail[u] <= 0) continue;
                int best_w = -1;
                double best_val = 1e18;
                for (int w = 0; w < n; ++w) {
                    if (w == u || evacuate_now[w]) continue;
                    int d_uw = ctx.dist[u][w];
                    if (d_uw >= ctx.rem_steps || d_uw > ctx.horizon) continue;
                    if (front_pot[w] > front_pot[u] - 1.25 || d_uw + front_pot[w] > front_pot[u] + 3.5) continue;
                    bool w_safe = (base_tl[w].owner[d_uw] == 1);
                    for (int k = d_uw + 1; k <= ctx.horizon && w_safe; ++k) if (base_tl[w].owner[k] != 1) w_safe = false;
                    if (w_safe && ctx.nodes[w].owner != 1) {
                        int w_ed = 99;
                        for (int e = 0; e < n; ++e) if (ctx.nodes[e].owner == 2) w_ed = std::min(w_ed, ctx.dist[e][w]);
                        if (w_ed <= d_uw) w_safe = false;
                    }
                    if (!w_safe) continue;
                    double crowd_pen = (cfg.deter_scale <= 0.05) ? 0.0 : (0.004 * std::max(0, hub_mass[w] - 120));
                    double cand_val = 0.92 * d_uw + front_pot[w] - 0.08 * ctx.nodes[w].growth + crowd_pen;
                    if (cand_val < best_val) { best_val = cand_val; best_w = w; }
                }
                if (best_w != -1) {
                    int amt = avail[u];
                    emit(u, best_w, amt);
                    hub_mass[best_w] += amt;
                    avail[u] = 0;
                }
            }
        }
    }

    std::vector<Order> orders;
    orders.reserve(16);
    for (int i = 0; i < n; ++i)
        for (int j = 0; j < n; ++j)
            if (send_mat[i][j] > 0) orders.push_back({i, j, send_mat[i][j]});
    return orders;
}

// ============================================================================
// CLIFF-FREE BALLISTIC LEAF EVALUATOR
// ============================================================================
double evaluate_leaf(const State& s, double fixed_r_eval) {
    int res = result(s);
    long long raw_t1 = 0, raw_t2 = 0;
    for (const auto& nd : s.nodes) {
        if (nd.owner == 1) raw_t1 += nd.troops;
        else if (nd.owner == 2) raw_t2 += nd.troops;
    }
    for (const auto& fl : s.fleets) {
        if (fl.owner == 1) raw_t1 += fl.troops;
        else if (fl.owner == 2) raw_t2 += fl.troops;
    }
    if (res == 1) return 100000.0 + 200.0 * (210 - s.turn) + (double)(raw_t1 - raw_t2);
    if (res == 2) return -100000.0 - 200.0 * (210 - s.turn) + (double)(raw_t1 - raw_t2);
    if (res == 3) return 0.0;

    BotContext ctx;
    ctx.init(s);
    const int H = ctx.horizon;

    long long t1 = 0, t2 = 0;
    int g1 = 0, g2 = 0;
    int n1 = 0, n2 = 0;

    for (int i = 0; i < ctx.n; ++i) {
        auto tl = ctx.simulate_node(i, ctx.nodes[i].troops);
        int fo = tl.owner[H];
        int ft = tl.troops[H];
        if (fo == 1) { t1 += ft; g1 += ctx.nodes[i].growth; ++n1; }
        else if (fo == 2) { t2 += ft; g2 += ctx.nodes[i].growth; ++n2; }
    }
    for (const auto& fl : s.fleets) {
        if (fl.turns_left > H) {
            if (fl.owner == 1) t1 += fl.troops;
            else if (fl.owner == 2) t2 += fl.troops;
        }
    }

    if (n1 == 0 && t1 == 0) return -95000.0 - 150.0 * (210 - s.turn);
    if (n2 == 0 && t2 == 0) return 95000.0 + 150.0 * (210 - s.turn);

    int rem_after = std::max(0, ctx.rem_steps - H);
    double tau = (rem_after > 0) ? ((1.0 - std::exp(-fixed_r_eval * (double)rem_after)) / fixed_r_eval) : 0.0;

    double val = (double)(t1 - t2) + tau * (double)(g1 - g2) + 2.0 * (double)(n1 - n2);

    double ratio_term = 16.0 * std::log(((double)t1 + 90.0) / ((double)t2 + 90.0));
    if (ctx.rem_steps <= 25) ratio_term *= (double)ctx.rem_steps / 25.0;
    val += ratio_term;

    val += 0.008 * (double)std::min(t1, t2);

    double sum_w1 = 25.0, sum_d1 = 25.0 * 8.0;
    double sum_w2 = 25.0, sum_d2 = 25.0 * 8.0;
    for (int u = 0; u < ctx.n; ++u) {
        if (ctx.nodes[u].owner == 1 && ctx.nodes[u].troops > 0) {
            int best_d = 15;
            for (int e = 0; e < ctx.n; ++e) if (ctx.nodes[e].owner == 2) best_d = std::min(best_d, ctx.dist[u][e]);
            double w = (double)ctx.nodes[u].troops;
            sum_w1 += w;
            sum_d1 += w * (double)best_d;
        } else if (ctx.nodes[u].owner == 2 && ctx.nodes[u].troops > 0) {
            int best_d = 15;
            for (int m = 0; m < ctx.n; ++m) if (ctx.nodes[m].owner == 1) best_d = std::min(best_d, ctx.dist[u][m]);
            double w = (double)ctx.nodes[u].troops;
            sum_w2 += w;
            sum_d2 += w * (double)best_d;
        }
    }
    val += 1.2 * ((sum_d2 / sum_w2) - (sum_d1 / sum_w1));

    return val;
}

bool same_orders(const std::vector<Order>& a, const std::vector<Order>& b) {
    if (a.size() != b.size()) return false;
    for (std::size_t i = 0; i < a.size(); ++i) {
        if (a[i].from != b[i].from || a[i].to != b[i].to || a[i].troops != b[i].troops) return false;
    }
    return true;
}

enum class ContStyle { Tactical, ProtectedSpearhead };

double simulate_rollout(const State& s0,
                        const std::vector<Order>& first_my_orders,
                        ContStyle my_style,
                        const PolicyConfig& my_cont_cfg,
                        bool opp_use_tree_spearhead,
                        const PolicyConfig& opp_cfg,
                        int sim_steps,
                        double fixed_r_eval) {
    State cur;
    cur.turn = s0.turn;
    cur.max_turns = s0.max_turns;
    cur.nodes = s0.nodes;
    cur.fleets = s0.fleets;
    cur.fleets.reserve(96);

    State flipped;
    flipped.nodes.reserve(MAXN);
    flipped.fleets.reserve(96);

    std::vector<Fleet> scratch_moving;
    scratch_moving.reserve(96);

    for (int step_i = 0; step_i < sim_steps; ++step_i) {
        if (result(cur) != 0) break;
        std::vector<Order> m_ord;
        if (step_i == 0) {
            m_ord = first_my_orders;
        } else if (my_style == ContStyle::ProtectedSpearhead && step_i <= 3) {
            m_ord = run_tree_spearhead(cur, true);
        } else {
            PolicyConfig step_cfg = my_cont_cfg;
            if (step_i >= 2) step_cfg.skip_first_target = -1;
            m_ord = run_policy(cur, step_cfg);
        }
        fast_flip_into(cur, flipped);
        std::vector<Order> o_ord = opp_use_tree_spearhead
                                       ? run_tree_spearhead(flipped, false)
                                       : run_policy(flipped, opp_cfg);
        fast_step_inplace(cur, m_ord, o_ord, scratch_moving);
    }
    return evaluate_leaf(cur, fixed_r_eval);
}

} // namespace

std::vector<Order> decide(const State& s) {
    const auto t_start = std::chrono::steady_clock::now();
    const double budget_ms = (s.turn == 1) ? 450.0 : 34.0;

    g_geom.init_from(s);
    g_opp_profile.observe(s);

    PolicyConfig base_cfg{};
    std::vector<Order> base_orders = run_policy(s, base_cfg);

    int rem = std::max(0, s.max_turns - s.turn + 1);
    if (rem <= 1 || s.nodes.empty()) return base_orders;

    BotContext root_ctx;
    root_ctx.init(s);
    long long root_t1 = 0, root_t2 = 0;
    int proj_g1 = 0, proj_g2 = 0;
    for (int i = 0; i < root_ctx.n; ++i) {
        if (s.nodes[i].owner == 1) root_t1 += s.nodes[i].troops;
        else if (s.nodes[i].owner == 2) root_t2 += s.nodes[i].troops;
        auto tl = root_ctx.simulate_node(i, s.nodes[i].troops);
        if (tl.owner[root_ctx.horizon] == 1) proj_g1 += s.nodes[i].growth;
        else if (tl.owner[root_ctx.horizon] == 2) proj_g2 += s.nodes[i].growth;
    }
    for (const auto& fl : s.fleets) {
        if (fl.owner == 1) root_t1 += fl.troops;
        else if (fl.owner == 2) root_t2 += fl.troops;
    }
    double root_min_army = (double)std::min(root_t1, root_t2);

    double fixed_r_eval = 0.032;
    if (root_min_army > 360.0) {
        double frac = std::min(1.0, (root_min_army - 360.0) / 440.0);
        fixed_r_eval = 0.032 - frac * (0.032 - 0.007);
    }
    if (rem <= 45) {
        double efrac = std::min(1.0, (double)(45 - rem) / 25.0);
        fixed_r_eval = std::min(fixed_r_eval, 0.022 - efrac * (0.022 - 0.005));
    }

    struct Candidate {
        std::vector<Order> orders;
        ContStyle style;
        PolicyConfig cont_cfg;
        double prior_bonus;
    };
    std::vector<Candidate> cands;
    cands.reserve(12);

    PolicyConfig fast_cont{};
    fast_cont.use_open_scheduler = false;

    auto add_raw_cand = [&](std::vector<Order>&& ord, ContStyle st, const PolicyConfig& c_cfg, double prior) {
        for (const auto& ex : cands) {
            if (same_orders(ex.orders, ord)) return;
        }
        cands.push_back({std::move(ord), st, c_cfg, prior});
    };

    auto add_cand = [&](const PolicyConfig& gen_cfg, const PolicyConfig& c_cfg, double prior) {
        add_raw_cand(run_policy(s, gen_cfg), ContStyle::Tactical, c_cfg, prior);
    };

    cands.push_back({base_orders, ContStyle::Tactical, fast_cont, 1.5});

    if (s.turn <= 4) {
        for (double r_op : {0.019, 0.032, 0.045, 0.068, 0.080}) {
            PolicyConfig c = base_cfg;
            c.open_r = r_op;
            PolicyConfig cc = fast_cont;
            cc.disc_r_override = std::min(0.045, r_op);
            add_cand(c, cc, 0.0);
        }
        if (s.turn == 1) {
            for (int hold_amt : {34, 42}) {
                PolicyConfig c = base_cfg;
                c.t1_hold_reserve = hold_amt;
                c.open_r = 0.032;
                add_cand(c, fast_cont, 0.0);
            }
            {
                PolicyConfig c = base_cfg;
                c.escort_contested_open = true;
                c.open_r = 0.028;
                add_cand(c, fast_cont, 0.0);
            }
        }
        for (double r_op : {0.026, 0.038}) {
            PolicyConfig c = base_cfg;
            c.open_r = r_op;
            c.allow_open_equidist = true;
            PolicyConfig cc = fast_cont;
            cc.disc_r_override = r_op;
            cc.allow_open_equidist = true;
            add_cand(c, cc, 0.0);
        }
    } else {
        bool winning_on_growth_while_smaller = (proj_g1 > proj_g2 && root_t1 < root_t2 &&
                                                root_t1 + (long long)rem * (proj_g1 - proj_g2) > root_t2 + 90);
        bool winning_huge_stalemate = (root_min_army >= 1800.0 && proj_g1 > proj_g2 &&
                                       root_t1 + (long long)rem * (proj_g1 - proj_g2) > root_t2 + 70 &&
                                       root_t1 < (long long)(1.22 * (double)root_t2) + 120);
        bool guard_zero_keep_race = (winning_on_growth_while_smaller || winning_huge_stalemate);

        if (!guard_zero_keep_race) {
            add_raw_cand(run_tree_spearhead(s, true), ContStyle::ProtectedSpearhead, fast_cont, 0.0);
        }

        {
            PolicyConfig c = base_cfg;
            c.deter_scale = guard_zero_keep_race ? 0.70 : 0.35;
            c.fork_first = true;
            c.use_open_scheduler = false;
            add_cand(c, fast_cont, 0.0);
        }

        if (root_min_army >= 500.0) {
            PolicyConfig c = base_cfg;
            c.force_harvest_one = true;
            c.use_open_scheduler = false;
            add_cand(c, fast_cont, 0.0);
        }

        if (!guard_zero_keep_race) {
            PolicyConfig c = base_cfg;
            c.deter_scale = 0.68;
            c.breach_beta = 0.78;
            c.use_open_scheduler = false;
            PolicyConfig cc = fast_cont;
            cc.deter_scale = 0.78;
            cc.breach_beta = 0.85;
            add_cand(c, cc, 0.0);
        }

        {
            PolicyConfig c = base_cfg;
            c.deter_scale = 0.75;
            c.force_pin_trap = true;
            c.use_open_scheduler = false;
            PolicyConfig cc = fast_cont;
            cc.deter_scale = 0.55;
            cc.fork_first = true;
            add_cand(c, cc, 0.0);
        }

        {
            PolicyConfig c = base_cfg;
            c.consolidate_only = true;
            c.use_open_scheduler = false;
            add_cand(c, fast_cont, 0.0);
        }

        for (const auto& o : base_orders) {
            if (s.nodes[o.to].owner != 1) {
                PolicyConfig c = base_cfg;
                c.skip_first_target = o.to;
                c.use_open_scheduler = false;
                add_cand(c, fast_cont, 0.0);
                break;
            }
        }
    }

    if (cands.size() <= 1) return base_orders;

    PolicyConfig opp_tactical{};
    opp_tactical.deter_scale = 0.80;
    opp_tactical.breach_beta = 0.88;
    opp_tactical.fork_first = true;
    opp_tactical.open_r = 0.026;
    opp_tactical.use_open_scheduler = false;

    PolicyConfig opp_punish{};
    opp_punish.deter_scale = 0.25;
    opp_punish.breach_beta = 0.56;
    opp_punish.t1_hold_reserve = 38;
    opp_punish.allow_open_equidist = false;
    opp_punish.open_r = 0.034;
    opp_punish.use_open_scheduler = false;

    const int sim_steps = (s.turn == 1) ? std::min(20, rem) : std::min(12, rem);

    const double w_tree = g_opp_profile.tree_weight();
    const double w_tact = 0.55 * (1.0 - w_tree);
    const double w_pun  = 0.45 * (1.0 - w_tree);

    int best_idx = 0;
    double best_score = -1e18;

    for (std::size_t i = 0; i < cands.size(); ++i) {
        if (i >= 1) {
            double elapsed = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t_start).count();
            if (elapsed > budget_ms) break;
        }
        double v1 = simulate_rollout(s, cands[i].orders, cands[i].style, cands[i].cont_cfg, true,  opp_tactical, sim_steps, fixed_r_eval);
        double v2 = simulate_rollout(s, cands[i].orders, cands[i].style, cands[i].cont_cfg, false, opp_tactical, sim_steps, fixed_r_eval);
        double v3 = simulate_rollout(s, cands[i].orders, cands[i].style, cands[i].cont_cfg, false, opp_punish,   sim_steps, fixed_r_eval);

        double worst_v = std::min({v1, v2, v3});
        double avg_v = w_tree * v1 + w_tact * v2 + w_pun * v3;
        double combined = 0.42 * worst_v + 0.58 * avg_v + cands[i].prior_bonus;
        if (combined > best_score) {
            best_score = combined;
            best_idx = (int)i;
        }
    }

    return cands[best_idx].orders;
}
