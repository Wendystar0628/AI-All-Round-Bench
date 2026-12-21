#include "engine.hpp"
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <utility>
#include <vector>

namespace {

using Clock = std::chrono::steady_clock;

constexpr int MAX_N = 24;
constexpr int MAX_H = 23; // Covers distances 2..20 plus timeline lookahead buffer.

struct NodePoint {
    int owner;
    int troops;
};

struct FastOrder {
    int from, to, troops;
};

/** Tuning parameters defining a tactical/economic playstyle candidate. */
struct HeurCfg {
    double deter_pct = 0.60;
    double backup_pct = 0.45;
    int early_econ_h = 32;
    int mid_econ_h = 46;
    int strike_margin = 6;
    bool allow_slow_neutrals = true;
    bool allow_strikes = true;
    bool allow_forks = true;
    bool hold_only = false;
    int force_strike_target = -1;
    bool force_sync_wave = false;
    int forbid_target = -1;
    bool rear_stage_enable = true;
    int rear_stage_min_turn = 14;
    bool pool_front_shift = false;
    bool safe_stalemate_neu = false;
    bool end_raid = false;
};

/** Compact ring-buffer state representation used inside rollout search. */
struct FastState {
    int n = 0;
    int turn = 1;
    int max_turns = 200;
    int cursor = 0;
    int owner[MAX_N]{};
    int troops[MAX_N]{};
    int growth[MAX_N]{};
    int arriving[3][24][MAX_N]{};
    int in_flight[3]{};

    void init(const State& s) {
        n = std::min((int)s.nodes.size(), MAX_N);
        turn = s.turn;
        max_turns = s.max_turns;
        cursor = 0;
        std::fill(&arriving[0][0][0], &arriving[0][0][0] + 3 * 24 * MAX_N, 0);
        in_flight[0] = in_flight[1] = in_flight[2] = 0;
        for (int i = 0; i < n; ++i) {
            owner[i] = s.nodes[i].owner;
            troops[i] = s.nodes[i].troops;
            growth[i] = s.nodes[i].growth;
        }
        for (const auto& f : s.fleets) {
            if (f.to >= 0 && f.to < n && (f.owner == 1 || f.owner == 2) &&
                f.turns_left >= 1 && f.turns_left <= 20) {
                int slot = (cursor + f.turns_left) % 24;
                arriving[f.owner][slot][f.to] += f.troops;
                in_flight[f.owner] += f.troops;
            }
        }
    }

    inline void add_order(int who, int from, int to, int amt, const std::vector<std::vector<int>>& dist) {
        if (from < 0 || from >= n || to < 0 || to >= n || from == to) return;
        if (owner[from] != who || amt <= 0 || amt > troops[from]) return;
        troops[from] -= amt;
        int d = dist[from][to];
        int slot = (cursor + d) % 24;
        arriving[who][slot][to] += amt;
        in_flight[who] += amt;
    }

    inline void step_turn() {
        cursor = (cursor + 1) % 24;
        for (int v = 0; v < n; ++v) {
            if (owner[v] != 0) troops[v] += growth[v];
            int f1 = arriving[1][cursor][v];
            int f2 = arriving[2][cursor][v];
            if (f1 > 0 || f2 > 0) {
                arriving[1][cursor][v] = 0;
                arriving[2][cursor][v] = 0;
                in_flight[1] -= f1;
                in_flight[2] -= f2;
                int sums[3] = {0, f1, f2};
                bool part[3] = {false, f1 > 0, f2 > 0};
                sums[owner[v]] += troops[v];
                part[owner[v]] = true;

                int top = -1, second = 0, top_owner = owner[v];
                bool tie = false;
                for (int p = 0; p < 3; ++p) {
                    if (!part[p]) continue;
                    if (sums[p] > top) {
                        second = top < 0 ? 0 : top;
                        top = sums[p];
                        top_owner = p;
                        tie = false;
                    } else if (sums[p] == top) {
                        second = top;
                        tie = true;
                    } else if (sums[p] > second) {
                        second = sums[p];
                    }
                }
                if (!tie) owner[v] = top_owner;
                troops[v] = tie ? 0 : (top - second);
            }
        }
        ++turn;
    }

    inline int check_result() const {
        bool alive[3]{};
        long long tot[3]{};
        alive[1] = in_flight[1] > 0;
        alive[2] = in_flight[2] > 0;
        tot[1] = in_flight[1];
        tot[2] = in_flight[2];
        for (int i = 0; i < n; ++i) {
            alive[owner[i]] = true;
            tot[owner[i]] += troops[i];
        }
        if (!alive[1] && !alive[2]) return 3;
        if (!alive[1]) return 2;
        if (!alive[2]) return 1;
        if (turn <= max_turns) return 0;
        return tot[1] == tot[2] ? 3 : (tot[1] > tot[2] ? 1 : 2);
    }
};

inline const std::array<double, 25>& get_decay() {
    static const std::array<double, 25> decay = []() {
        std::array<double, 25> a{};
        for (int d = 0; d <= 24; ++d) a[d] = std::exp(-0.22 * d);
        return a;
    }();
    return decay;
}

/** Forward simulates node `v` over `H` steps with an optional extra arrival. */
inline void fast_sim_node(
    const FastState& fs, int v, int H, int init_override,
    int extra_who, int extra_step, int extra_amt, NodePoint* out_pts
) {
    int owner = fs.owner[v];
    int troops = (init_override >= 0) ? init_override : fs.troops[v];
    int g = fs.growth[v];
    if (out_pts) out_pts[0] = {owner, troops};
    for (int k = 1; k <= H; ++k) {
        if (owner != 0) troops += g;
        int slot = (fs.cursor + k) % 24;
        int f1 = fs.arriving[1][slot][v];
        int f2 = fs.arriving[2][slot][v];
        if (k == extra_step && extra_amt > 0) {
            if (extra_who == 1) f1 += extra_amt;
            else if (extra_who == 2) f2 += extra_amt;
        }
        if (f1 > 0 || f2 > 0) {
            int sums[3] = {0, f1, f2};
            bool part[3] = {false, f1 > 0, f2 > 0};
            sums[owner] += troops;
            part[owner] = true;
            int top = -1, second = 0, top_owner = owner;
            bool tie = false;
            for (int p = 0; p < 3; ++p) {
                if (!part[p]) continue;
                if (sums[p] > top) {
                    second = top < 0 ? 0 : top;
                    top = sums[p];
                    top_owner = p;
                    tie = false;
                } else if (sums[p] == top) {
                    second = top;
                    tie = true;
                } else if (sums[p] > second) {
                    second = sums[p];
                }
            }
            if (!tie) owner = top_owner;
            troops = tie ? 0 : (top - second);
        }
        if (out_pts) out_pts[k] = {owner, troops};
    }
}

inline bool fast_holds_after(
    const FastState& fs, int v, int H, int init_override,
    int extra_who, int extra_step, int extra_amt,
    int target_owner, int from_k, int to_k
) {
    NodePoint pts[MAX_H];
    fast_sim_node(fs, v, H, init_override, extra_who, extra_step, extra_amt, pts);
    for (int k = from_k; k <= to_k; ++k) {
        if (pts[k].owner != target_owner) return false;
    }
    return true;
}

/** Per-state timeline, influence fields, and exact defense/capture queries. */
struct FastCtx {
    const FastState* fs = nullptr;
    int who = 1, opp = 2;
    int n = 0, rem = 0, h = 0;
    const int (*dist)[MAX_N] = nullptr;

    NodePoint tl[MAX_N][MAX_H]{};
    bool has_fleet[MAX_N]{};
    bool has_opp_fleet[MAX_N]{};
    int first_lost[MAX_N]{};
    int min_keep[MAX_N]{};
    bool savable[MAX_N]{};
    int enemy_dist[MAX_N]{};
    int my_dist[MAX_N]{};
    double my_inf[MAX_N]{};
    double en_inf[MAX_N]{};
    int min_our_enemy_dist = 99;
    int my_total = 0, en_total = 0;
    int my_growth = 0, en_growth = 0;
    int enemy_cap_step[MAX_N]{};
    int my_cap_step[MAX_N]{};
    int contest_loss_step[MAX_N]{};
    int my_atk_step[MAX_N]{};
    int my_atk_amt[MAX_N]{};
    int need_cache[MAX_N][MAX_H]{};

    void init(const FastState& st, int player, const int dmat[MAX_N][MAX_N]) {
        fs = &st;
        who = player;
        opp = 3 - player;
        n = st.n;
        rem = st.max_turns - st.turn + 1;
        h = std::min(22, rem);
        dist = dmat;
        const auto& decay = get_decay();

        my_total = st.in_flight[who];
        en_total = st.in_flight[opp];
        my_growth = 0;
        en_growth = 0;
        min_our_enemy_dist = 99;

        for (int i = 0; i < n; ++i) {
            has_fleet[i] = false;
            has_opp_fleet[i] = false;
            first_lost[i] = 0;
            min_keep[i] = 0;
            savable[i] = false;
            enemy_cap_step[i] = 0;
            my_cap_step[i] = 0;
            contest_loss_step[i] = 0;
            my_atk_step[i] = 0;
            my_atk_amt[i] = 0;
            enemy_dist[i] = 99;
            my_dist[i] = 99;
            my_inf[i] = 0.0;
            en_inf[i] = 0.0;
            for (int k = 0; k < MAX_H; ++k) need_cache[i][k] = -2;
        }

        for (int v = 0; v < n; ++v) {
            for (int k = 1; k <= h; ++k) {
                int slot = (st.cursor + k) % 24;
                int f_who = st.arriving[who][slot][v];
                int f_opp = st.arriving[opp][slot][v];
                if (f_who > 0 || f_opp > 0) has_fleet[v] = true;
                if (f_opp > 0) has_opp_fleet[v] = true;
                if (f_who > 0) {
                    my_inf[v] += f_who * decay[std::min(20, k)];
                    if (st.owner[v] == opp && my_atk_step[v] == 0) {
                        my_atk_step[v] = k;
                        my_atk_amt[v] = f_who;
                    }
                }
                if (f_opp > 0) en_inf[v] += f_opp * decay[std::min(20, k)];
            }
        }

        for (int i = 0; i < n; ++i) {
            if (st.owner[i] == who) { my_total += st.troops[i]; my_growth += st.growth[i]; }
            else if (st.owner[i] == opp) { en_total += st.troops[i]; en_growth += st.growth[i]; }

            for (int j = 0; j < n; ++j) {
                int d = dist[i][j];
                if (st.owner[j] == opp) {
                    enemy_dist[i] = std::min(enemy_dist[i], d);
                    en_inf[i] += (st.troops[j] + st.growth[j] * 3.0) * decay[d];
                } else if (st.owner[j] == who) {
                    my_dist[i] = std::min(my_dist[i], d);
                    my_inf[i] += (st.troops[j] + st.growth[j] * 3.0) * decay[d];
                }
            }
            if (st.owner[i] == who) min_our_enemy_dist = std::min(min_our_enemy_dist, enemy_dist[i]);

            if (has_fleet[i]) {
                fast_sim_node(st, i, h, -1, 0, 0, 0, tl[i]);
            } else {
                int ow = st.owner[i], tr = st.troops[i], g = st.growth[i];
                tl[i][0] = {ow, tr};
                for (int k = 1; k <= h; ++k) {
                    if (ow != 0) tr += g;
                    tl[i][k] = {ow, tr};
                }
            }

            if (st.owner[i] == 0 && has_fleet[i]) {
                for (int k = 1; k <= h; ++k) {
                    if (tl[i][k].owner == who) { my_cap_step[i] = k; break; }
                    if (tl[i][k].owner == opp) break;
                }
            }
            if (has_opp_fleet[i]) {
                for (int k = 1; k <= h; ++k) {
                    if (tl[i][k].owner == opp) {
                        if (st.owner[i] == 0) {
                            if (my_cap_step[i] > 0 && k > my_cap_step[i]) contest_loss_step[i] = k;
                            else enemy_cap_step[i] = k;
                        }
                        break;
                    }
                }
            }

            if (st.owner[i] == who) {
                if (!has_opp_fleet[i]) {
                    min_keep[i] = 0;
                    savable[i] = true;
                } else {
                    for (int k = 1; k <= h; ++k) {
                        if (tl[i][k].owner != who) { first_lost[i] = k; break; }
                    }
                    if (first_lost[i] == 0 && fast_holds_after(st, i, h, 0, 0, 0, 0, who, 1, h)) {
                        min_keep[i] = 0;
                        savable[i] = true;
                    } else if (fast_holds_after(st, i, h, st.troops[i], 0, 0, 0, who, 1, h)) {
                        int lo = 0, hi = st.troops[i];
                        while (lo < hi) {
                            int mid = (lo + hi) >> 1;
                            if (fast_holds_after(st, i, h, mid, 0, 0, 0, who, 1, h)) hi = mid;
                            else lo = mid + 1;
                        }
                        min_keep[i] = lo;
                        savable[i] = true;
                    } else {
                        min_keep[i] = st.troops[i] + 1;
                        savable[i] = false;
                    }
                }
            }
        }
    }

    /** Binary searches minimum troops arriving at step `d` to capture and hold `v`. */
    inline int get_need(int v, int d, int extra_hold = 4) {
        if (d <= 0 || d >= rem) return -1;
        if (extra_hold == 4 && need_cache[v][d] != -2) return need_cache[v][d];
        int hold_to = std::min(h, d + extra_hold);
        if (d > hold_to) return -1;
        if (fast_holds_after(*fs, v, hold_to, -1, who, d, 0, who, d, hold_to)) {
            if (extra_hold == 4) need_cache[v][d] = 0;
            return 0;
        }
        int hi = 1;
        while (hi <= 200000 && !fast_holds_after(*fs, v, hold_to, -1, who, d, hi, who, d, hold_to)) {
            hi *= 2;
        }
        if (hi > 200000) {
            if (extra_hold == 4) need_cache[v][d] = -1;
            return -1;
        }
        int lo = 1;
        while (lo < hi) {
            int mid = (lo + hi) >> 1;
            if (fast_holds_after(*fs, v, hold_to, -1, who, d, mid, who, d, hold_to)) hi = mid;
            else lo = mid + 1;
        }
        if (extra_hold == 4) need_cache[v][d] = lo;
        return lo;
    }

    /** Estimates worst-case enemy defense at `v` including neighbor reinforcements within `d - 1`. */
    inline int enemy_react_def(int v, int d, int already_bonus, bool exact_d_base) const {
        if (d <= 0 || d >= h) return 999999;
        int def = exact_d_base ? tl[v][d].troops : (tl[v][d - 1].troops + (tl[v][d - 1].owner == opp ? fs->growth[v] : 0));
        for (int e = 0; e < n; ++e) {
            if (e != v && fs->owner[e] == opp && dist[e][v] <= d - 1) {
                def += fs->troops[e] + (d - 1 - dist[e][v]) * fs->growth[e] + 1;
            }
        }
        if (already_bonus > 0) {
            int already = 0;
            for (int k = 1; k <= h; ++k) {
                int slot = (fs->cursor + k) % 24;
                already += fs->arriving[who][slot][v];
            }
            if (already > 0) def += already_bonus;
        }
        return def;
    }
};

/** Attempts to defend `v` at future loss step `k_loss` using nearby friendly nodes. */
template <typename EmitFn>
inline bool try_defend_at_step(
    FastCtx& ctx, int v, int k_loss,
    const int cur_troops[MAX_N], const bool doomed[MAX_N],
    int avail_combat[MAX_N], int avail_safe[MAX_N],
    bool use_combat_pool, const EmitFn& emit
) {
    const FastState& fs = *ctx.fs;
    const int n = ctx.n;
    const int who = ctx.who;
    int need = ctx.get_need(v, k_loss, ctx.h - k_loss);
    if (need <= 0) return false;

    int can_supply = 0;
    std::pair<int, int> helpers[MAX_N];
    int hcnt = 0;
    for (int w = 0; w < n; ++w) {
        if (w == v || fs.owner[w] != who) continue;
        int d = ctx.dist[w][v];
        if (d > k_loss) continue;
        int safe_w = 0;
        if (use_combat_pool) {
            safe_w = std::max(0, cur_troops[w] - ctx.min_keep[w]);
            if (ctx.first_lost[w] > 0 && !ctx.savable[w]) safe_w = 0;
        } else if (!doomed[w]) {
            safe_w = avail_safe[w];
        }
        if (safe_w > 0) {
            can_supply += safe_w;
            helpers[hcnt++] = {d, w};
        }
    }

    int rem_after = std::max(0, ctx.rem - k_loss);
    bool worth_saving = (2 * fs.growth[v] * rem_after + 10 >= need) || (fs.turn <= 25);
    if (can_supply < need || !worth_saving) return false;

    std::sort(helpers, helpers + hcnt, std::greater<>());
    int rem_need = need;
    for (int hi = 0; hi < hcnt && rem_need > 0; ++hi) {
        int d = helpers[hi].first, w = helpers[hi].second;
        int pool = use_combat_pool ? avail_combat[w] : avail_safe[w];
        if (pool <= 0) continue;
        int take = std::min(rem_need, pool);
        if (d == k_loss) {
            emit(w, v, take);
        } else {
            avail_combat[w] = std::max(0, avail_combat[w] - take);
            avail_safe[w] = std::max(0, avail_safe[w] - take);
        }
        rem_need -= take;
    }
    return true;
}

/** Deterministic parameterized tactical/economic heuristic policy. */
inline int decide_heur(FastCtx& ctx, const HeurCfg& cfg, FastOrder* out_orders) {
    const FastState& fs = *ctx.fs;
    const int n = ctx.n;
    const int rem = ctx.rem;
    const int who = ctx.who;
    const int opp = ctx.opp;
    if (rem <= 1) return 0;

    int cur_troops[MAX_N]{};
    int avail_combat[MAX_N]{};
    int avail_safe[MAX_N]{};
    bool doomed[MAX_N]{};
    for (int i = 0; i < n; ++i) if (fs.owner[i] == who) cur_troops[i] = fs.troops[i];

    int ocnt = 0;
    auto emit = [&](int from, int to, int troops) {
        if (from == to || troops <= 0 || cur_troops[from] < troops || ocnt >= 128) return;
        cur_troops[from] -= troops;
        avail_combat[from] = std::min(avail_combat[from], cur_troops[from]);
        avail_safe[from] = std::min(avail_safe[from], cur_troops[from]);
        out_orders[ocnt++] = {from, to, troops};
    };

    // 1. Two-pass in-flight defense: mark all doomed nodes first, then evacuate safely.
    for (int v = 0; v < n; ++v) {
        if (fs.owner[v] != who) continue;
        if (ctx.first_lost[v] == 0 || ctx.savable[v]) {
            avail_combat[v] = avail_safe[v] = std::max(0, cur_troops[v] - ctx.min_keep[v]);
            continue;
        }
        if (try_defend_at_step(ctx, v, ctx.first_lost[v], cur_troops, doomed, avail_combat, avail_safe, true, emit)) {
            avail_combat[v] = avail_safe[v] = 0;
        } else {
            doomed[v] = true;
            avail_combat[v] = avail_safe[v] = 0;
        }
    }
    for (int v = 0; v < n; ++v) {
        if (fs.owner[v] != who || !doomed[v] || ctx.first_lost[v] != 1 || cur_troops[v] <= 0) continue;
        int best_to = -1, best_sc = -1000000;
        for (int u = 0; u < n; ++u) {
            if (u == v || ctx.dist[v][u] >= rem) continue;
            if (fs.owner[u] == who && !doomed[u] &&
                (ctx.first_lost[u] == 0 || ctx.first_lost[u] > ctx.dist[v][u])) {
                int sc = 1000 - ctx.dist[v][u] * 20 - ctx.enemy_dist[u] * 5;
                if (sc > best_sc) { best_sc = sc; best_to = u; }
            }
        }
        if (best_to < 0) {
            for (int u = 0; u < n; ++u) {
                if (u == v || ctx.dist[v][u] >= rem) continue;
                int sc = (fs.owner[u] == opp ? 500 : 100) - ctx.dist[v][u] * 10;
                if (sc > best_sc) { best_sc = sc; best_to = u; }
            }
        }
        if (best_to >= 0) emit(v, best_to, cur_troops[v]);
    }

    // 2. Snapshot deterrence reserve
    int base_cap[MAX_N];
    for (int i = 0; i < n; ++i) base_cap[i] = avail_combat[i];
    int local_keep[MAX_N]{};
    bool is_rear[MAX_N]{};
    for (int u = 0; u < n; ++u) {
        if (fs.owner[u] != who || doomed[u]) continue;
        is_rear[u] = (ctx.enemy_dist[u] >= rem) ||
                     (ctx.enemy_dist[u] >= 7 && ctx.enemy_dist[u] >= ctx.min_our_enemy_dist + 2);
        if (is_rear[u]) {
            local_keep[u] = ctx.min_keep[u];
            avail_safe[u] = avail_combat[u];
            continue;
        }
        int max_threat = 0;
        for (int d = 2; d <= 12 && d < rem; ++d) {
            if (fs.turn <= 5 && d >= 10) break;
            int enemy_sum = 0;
            for (int e = 0; e < n; ++e) if (fs.owner[e] == opp && ctx.dist[e][u] <= d) enemy_sum += fs.troops[e];
            if (enemy_sum == 0) continue;
            int u_at_d = d * fs.growth[u];
            int backup = 0;
            for (int w = 0; w < n; ++w) {
                if (w != u && fs.owner[w] == who && !doomed[w] && ctx.dist[w][u] <= d - 1) {
                    backup += base_cap[w] + (d - 1 - ctx.dist[w][u]) * fs.growth[w];
                }
            }
            int eff_enemy = (d <= 4) ? enemy_sum : (enemy_sum * 80) / 100;
            int threat = eff_enemy - u_at_d - (int)(backup * cfg.backup_pct);
            if (d <= 5) {
                int direct_deter = (int)(enemy_sum * cfg.deter_pct) - u_at_d - (backup * 35) / 100;
                threat = std::max(threat, direct_deter);
            }
            max_threat = std::max(max_threat, threat);
        }
        local_keep[u] = std::max(ctx.min_keep[u], max_threat);
        avail_safe[u] = std::max(0, std::min(avail_combat[u], cur_troops[u] - local_keep[u]));
    }

    auto counter_safe = [&](int u, int v, int amt) -> bool {
        if (is_rear[u]) return true;
        int left_u = cur_troops[u] - amt;
        if (left_u >= local_keep[u]) return true;
        for (int r = 2; r <= 6 && r < rem; ++r) {
            int en_sum = 0;
            for (int e = 0; e < n; ++e) if (e != v && fs.owner[e] == opp && ctx.dist[e][u] <= r) en_sum += fs.troops[e];
            if (en_sum == 0) continue;
            int backup_u = 0;
            for (int w = 0; w < n; ++w) {
                if (w != u && fs.owner[w] == who && !doomed[w] && ctx.dist[w][u] <= r - 1) {
                    backup_u += (cur_troops[w] / 2) + (r - 1 - ctx.dist[w][u]) * fs.growth[w];
                }
            }
            if (en_sum > left_u + r * fs.growth[u] + backup_u + 8) {
                if (fs.growth[v] <= fs.growth[u]) return false;
            }
        }
        return true;
    };

    bool targeted[MAX_N]{};
    if (cfg.forbid_target >= 0 && cfg.forbid_target < n) targeted[cfg.forbid_target] = true;

    int local_enemy_cap[MAX_N]{};
    for (int i = 0; i < n; ++i) local_enemy_cap[i] = ctx.enemy_cap_step[i];

    // 2a. Defend our own in-flight neutral captures threatened by incoming enemy fleets
    if (!cfg.hold_only) {
        for (int v = 0; v < n; ++v) {
            int k_loss = ctx.contest_loss_step[v];
            if (k_loss <= 0 || targeted[v]) continue;
            if (try_defend_at_step(ctx, v, k_loss, cur_troops, doomed, avail_combat, avail_safe, false, emit)) {
                targeted[v] = true;
            } else {
                local_enemy_cap[v] = k_loss;
            }
        }
    }

    // 2b. Synchronized wave join on existing in-flight friendly attacks
    if (!cfg.hold_only) {
        for (int v = 0; v < n; ++v) {
            int k_atk = ctx.my_atk_step[v];
            if (k_atk < 2 || k_atk >= rem || k_atk >= ctx.h || targeted[v]) continue;
            if (fs.owner[v] != opp || ctx.my_atk_amt[v] < 12) continue;
            int react_def = ctx.enemy_react_def(v, k_atk, 0, false);
            int cur_win = (ctx.tl[v][k_atk].owner == who) ? ctx.tl[v][k_atk].troops : 0;
            int deficit = 0;
            if (ctx.tl[v][k_atk].owner == opp) deficit = ctx.tl[v][k_atk].troops + react_def - ctx.tl[v][k_atk - 1].troops + 4;
            else if (cur_win < react_def - ctx.tl[v][k_atk - 1].troops + 4) deficit = react_def + 4 - ctx.my_atk_amt[v];
            if (deficit <= 0) continue;

            int avail_join = 0;
            std::pair<int, int> jsrcs[MAX_N];
            int jcnt = 0;
            for (int u = 0; u < n; ++u) {
                if (fs.owner[u] == who && !doomed[u] && ctx.dist[u][v] == k_atk && avail_combat[u] >= 5) {
                    avail_join += avail_combat[u];
                    jsrcs[jcnt++] = {avail_combat[u], u};
                }
            }
            if (avail_join < deficit) continue;
            std::sort(jsrcs, jsrcs + jcnt, std::greater<>());
            int left = deficit;
            bool ok = true;
            std::pair<int, int> jcmds[MAX_N];
            int cc = 0;
            for (int i = 0; i < jcnt && left > 0; ++i) {
                int u = jsrcs[i].second;
                int tk = std::min(left, avail_combat[u]);
                if (!counter_safe(u, v, tk) && ctx.my_total <= ctx.en_total * 1.15) { ok = false; break; }
                jcmds[cc++] = {u, tk};
                left -= tk;
            }
            if (ok && left == 0) {
                for (int i = 0; i < cc; ++i) emit(jcmds[i].first, v, jcmds[i].second);
                targeted[v] = true;
            }
        }
    }

    // 3. Snipe enemy neutral captures one turn after arrival
    for (int v = 0; v < n; ++v) {
        if (local_enemy_cap[v] <= 0 || ctx.tl[v][ctx.h].owner == who || targeted[v]) continue;
        int k_snipe = local_enemy_cap[v] + 1;
        if (k_snipe >= rem || k_snipe >= ctx.h) continue;
        int need = ctx.get_need(v, k_snipe);
        if (need <= 0 || 2 * fs.growth[v] * (rem - k_snipe) <= need + 2) continue;

        int best_u = -1;
        for (int u = 0; u < n; ++u) {
            if (fs.owner[u] == who && !doomed[u] && avail_safe[u] >= need && ctx.dist[u][v] == k_snipe) {
                if (best_u < 0 || avail_safe[u] > avail_safe[best_u]) best_u = u;
            }
        }
        if (best_u >= 0) {
            emit(best_u, v, need);
            targeted[v] = true;
        } else {
            int wait_u = -1;
            for (int u = 0; u < n; ++u) {
                if (fs.owner[u] == who && !doomed[u] && ctx.dist[u][v] < k_snipe && avail_safe[u] >= need) {
                    if (wait_u < 0 || ctx.dist[u][v] > ctx.dist[wait_u][v]) wait_u = u;
                }
            }
            if (wait_u >= 0) {
                avail_safe[wait_u] -= need;
                avail_combat[wait_u] -= need;
                targeted[v] = true;
            }
        }
    }

    // 4. Forced candidate strike target
    if (cfg.force_strike_target >= 0 && cfg.force_strike_target < n &&
        !targeted[cfg.force_strike_target] && !cfg.hold_only) {
        int v = cfg.force_strike_target;
        if (fs.owner[v] == opp) {
            std::pair<int, int> srcs[MAX_N];
            int scnt = 0;
            for (int u = 0; u < n; ++u) {
                if (fs.owner[u] == who && !doomed[u] && avail_combat[u] >= 5 && ctx.dist[u][v] < rem) {
                    srcs[scnt++] = {ctx.dist[u][v], u};
                }
            }
            std::sort(srcs, srcs + scnt);
            int accum = 0;
            for (int k_idx = 0; k_idx < scnt; ++k_idx) {
                int d_max = srcs[k_idx].first;
                if (d_max > 9 || d_max >= rem || d_max >= ctx.h) break;
                accum += avail_combat[srcs[k_idx].second];
                if (ctx.tl[v][d_max].owner != opp) continue;
                int enemy_def = ctx.enemy_react_def(v, d_max, 0, true);
                int need_total = enemy_def + 4;
                if (accum >= need_total) {
                    bool ok = true;
                    if (cfg.force_sync_wave && k_idx >= 1 && d_max - srcs[0].first >= 2) {
                        std::pair<int, int> cmds[MAX_N];
                        int ccnt = 0;
                        int far_sum = 0, near_sum = 0;
                        for (int j = 0; j <= k_idx; ++j) {
                            int u = srcs[j].second;
                            int cap = avail_combat[u];
                            if (srcs[j].first >= d_max - 1) {
                                if (!counter_safe(u, v, cap) && ctx.my_total <= ctx.en_total * 1.15) { ok = false; break; }
                                cmds[ccnt++] = {u, cap};
                                far_sum += cap;
                            } else {
                                near_sum += cap;
                            }
                        }
                        if (ok && far_sum >= 15 && far_sum + near_sum >= need_total) {
                            for (int j = 0; j < ccnt; ++j) emit(cmds[j].first, v, cmds[j].second);
                            int need_near = std::max(0, need_total - far_sum);
                            for (int j = 0; j <= k_idx && need_near > 0; ++j) {
                                if (srcs[j].first < d_max - 1) {
                                    int u = srcs[j].second;
                                    int res = std::min(need_near, avail_combat[u]);
                                    avail_combat[u] -= res;
                                    avail_safe[u] = std::max(0, avail_safe[u] - res);
                                    need_near -= res;
                                }
                            }
                            targeted[v] = true;
                        }
                    } else {
                        int left = need_total;
                        std::pair<int, int> cmds[MAX_N];
                        int ccnt = 0;
                        for (int j = 0; j <= k_idx && left > 0; ++j) {
                            int u = srcs[j].second;
                            int tk = std::min(left, avail_combat[u]);
                            if (!counter_safe(u, v, tk) && ctx.my_total <= ctx.en_total * 1.2) { ok = false; break; }
                            cmds[ccnt++] = {u, tk};
                            left -= tk;
                        }
                        if (ok && left == 0) {
                            for (int j = 0; j < ccnt; ++j) emit(cmds[j].first, v, cmds[j].second);
                            targeted[v] = true;
                        }
                    }
                    break;
                }
            }
        }
    }

    int stage_hub = -1;
    if (!cfg.hold_only) {
        int total_avail_safe = 0;
        for (int u = 0; u < n; ++u) total_avail_safe += avail_safe[u];
        bool ahead_big = (ctx.my_total > ctx.en_total * 1.22 + 50 && ctx.my_growth >= ctx.en_growth);
        int econ_horizon = (fs.turn <= 14) ? cfg.early_econ_h : (ahead_big ? rem : std::min(rem, cfg.mid_econ_h));
        if (total_avail_safe > 220 && ctx.my_growth >= ctx.en_growth) econ_horizon = std::min(rem, std::max(cfg.mid_econ_h, 68));

        // 5. Greedy ROI expansion and direct single/multi-source strikes
        for (int iter = 0; iter < n; ++iter) {
            int best_to = -1;
            double best_score = 0.0;
            std::pair<int, int> best_cmds[4];
            int best_ccnt = 0;

            for (int v = 0; v < n; ++v) {
                if (targeted[v] || ctx.tl[v][ctx.h].owner == who || local_enemy_cap[v] > 0) continue;
                double inf_ratio = ctx.my_inf[v] / (ctx.en_inf[v] + 15.0);
                int g = fs.growth[v];

                std::pair<int, int> srcs[MAX_N];
                int scnt = 0;
                for (int u = 0; u < n; ++u) {
                    if (fs.owner[u] == who && !doomed[u] && u != v && ctx.dist[u][v] < rem && ctx.dist[u][v] < ctx.h) {
                        srcs[scnt++] = {ctx.dist[u][v], u};
                    }
                }
                if (scnt == 0) continue;
                std::sort(srcs, srcs + scnt);

                for (int m = 0; m < std::min(3, scnt); ++m) {
                    int d = srcs[m].first;
                    int st_owner = ctx.tl[v][d - 1].owner;
                    int st_troops = ctx.tl[v][d - 1].troops;
                    if (m > 0 && (st_owner != 0 || ctx.enemy_dist[v] <= d + 2)) break;

                    int need = ctx.get_need(v, d);
                    if (need <= 0) continue;

                    auto get_cap = [&](int u) -> int {
                        if (st_owner == opp) return avail_combat[u];
                        if (cfg.safe_stalemate_neu && st_owner == 0 && d <= 4 && g >= 2 &&
                            cur_troops[u] >= 120 && need <= cur_troops[u] / 4 &&
                            (cur_troops[u] - need) >= std::max(ctx.min_keep[u], (local_keep[u] * 70) / 100)) {
                            return std::max(avail_safe[u], need);
                        }
                        return avail_safe[u];
                    };

                    int cap_sum = 0;
                    for (int j = 0; j <= m; ++j) cap_sum += get_cap(srcs[j].second);
                    if (cap_sum < need) continue;

                    double net_val = 0.0;
                    if (st_owner == 0) {
                        if (!cfg.allow_slow_neutrals && (st_troops > 15 || g < 3)) continue;
                        if (!ahead_big && fs.turn > 3 && g == 1 && st_troops > 30 && rem > 65) continue;
                        if ((rem - d) * g <= st_troops + 4) continue;
                        int h_eval = std::min(rem, econ_horizon);
                        if (fs.turn >= 18 && ctx.my_total >= ctx.en_total * 0.92 &&
                            ctx.enemy_dist[v] >= d + 3 && g >= 3 && (rem - d) * g > st_troops * 2) {
                            h_eval = std::max(h_eval, std::min(rem, 66));
                        }
                        if (fs.turn >= 50 && (ahead_big || cfg.safe_stalemate_neu) && g >= 2 && (rem - d) * g > st_troops + 20) {
                            h_eval = std::max(h_eval, std::min(rem, 84));
                        }
                        double mult = 1.0;
                        if (ctx.enemy_dist[v] <= d + 3) {
                            if (inf_ratio >= 1.15) mult = 1.45;
                            else if (inf_ratio < 0.85 && ctx.enemy_dist[v] <= d) continue;
                            else mult = (fs.turn <= 3 && d >= 9) ? 0.80 : 1.20;
                        }
                        net_val = mult * g * std::max(0, h_eval - d) - st_troops;
                        if (net_val <= 2.0) continue;

                        int min_ed = 99, max_en = 0;
                        for (int e = 0; e < n; ++e) {
                            if (fs.owner[e] == opp && ctx.dist[e][v] <= d + 1) {
                                min_ed = std::min(min_ed, ctx.dist[e][v]);
                                max_en = std::max(max_en, fs.troops[e]);
                            }
                        }
                        if (min_ed <= d + 1 && max_en > g + 4) {
                            int guard = std::min(cap_sum - need, std::min(max_en - g, 14));
                            if (min_ed < d && guard < 6) continue;
                            need += std::max(0, guard / 2);
                        }
                    } else if (st_owner == opp) {
                        if (!cfg.allow_strikes) continue;
                        int react = ctx.enemy_react_def(v, d, 8, false);
                        if (react > need) {
                            int overpower = react + 3;
                            if (overpower <= cap_sum) need = overpower;
                            else continue;
                        }
                        if (!counter_safe(srcs[0].second, v, std::min(need, avail_combat[srcs[0].second])) && ctx.my_total <= ctx.en_total * 1.2) continue;
                        net_val = 2.2 * g * std::max(0, std::min(rem, 45) - d);
                    } else continue;

                    double roi = net_val / (need + 6.0) - 0.02 * d;
                    if (m > 0) roi *= 0.90;
                    if (roi > best_score) {
                        std::pair<int, int> cmds[4];
                        int ccnt = 0;
                        int left = need;
                        for (int j = 0; j <= m && left > 0; ++j) {
                            int u = srcs[j].second;
                            int cap = get_cap(u);
                            int take = std::min(left, cap);
                            if (take > 0) { cmds[ccnt++] = {u, take}; left -= take; }
                        }
                        if (left == 0) {
                            best_score = roi; best_to = v; best_ccnt = ccnt;
                            for (int j = 0; j < ccnt; ++j) best_cmds[j] = cmds[j];
                        }
                    }
                    break;
                }
            }
            if (best_to < 0) break;
            targeted[best_to] = true;
            for (int j = 0; j < best_ccnt; ++j) emit(best_cmds[j].first, best_to, best_cmds[j].second);
        }

        // Rear hub staging for high-value backyard neutrals
        if (cfg.rear_stage_enable && fs.turn >= cfg.rear_stage_min_turn && rem >= 45 && ctx.my_total >= ctx.en_total * 0.90) {
            double best_nv_sc = 0.0;
            int best_nv = -1;
            for (int v = 0; v < n; ++v) {
                if (fs.owner[v] != 0 || targeted[v] || ctx.tl[v][ctx.h].owner == who) continue;
                int my_d = ctx.my_dist[v];
                if (my_d >= ctx.enemy_dist[v] - 2) continue;
                if (fs.turn < 20) {
                    if (fs.growth[v] < 4 && !(fs.growth[v] >= 3 && fs.troops[v] <= 46)) continue;
                } else {
                    if (fs.growth[v] < 3 && !ahead_big) continue;
                }
                if ((rem - my_d) * fs.growth[v] <= fs.troops[v] * 2) continue;
                double sc = (double)(fs.growth[v] * std::min(rem - my_d, 68) - fs.troops[v]) / (fs.troops[v] + 10.0);
                if (sc > best_nv_sc) { best_nv_sc = sc; best_nv = v; }
            }
            if (best_nv >= 0) {
                int best_d = 99;
                for (int u = 0; u < n; ++u) {
                    if (fs.owner[u] == who && !doomed[u] && ctx.dist[u][best_nv] < best_d) {
                        best_d = ctx.dist[u][best_nv]; stage_hub = u;
                    }
                }
                if (stage_hub >= 0 && is_rear[stage_hub]) avail_safe[stage_hub] = 0;
                else stage_hub = -1;
            }
        }

        // 6. Two-pronged coordinated fork
        bool launched_fork = false;
        if (cfg.allow_forks) {
            int best_v1 = -1, best_v2 = -1;
            double best_fork_sc = 0.55;
            std::pair<int, int> fc1{0,0}, fc2{0,0};
            for (int v1 = 0; v1 < n; ++v1) {
                if (fs.owner[v1] != opp || targeted[v1] || fs.growth[v1] < 2) continue;
                for (int v2 = v1 + 1; v2 < n; ++v2) {
                    if (fs.owner[v2] != opp || targeted[v2] || fs.growth[v2] < 2) continue;
                    int u1 = -1, d1 = 99, u2 = -1, d2 = 99;
                    for (int u = 0; u < n; ++u) {
                        int cap_u = (ctx.my_total > ctx.en_total * 1.1) ? avail_combat[u] : avail_safe[u];
                        if (fs.owner[u] == who && !doomed[u] && cap_u >= 5) {
                            if (ctx.dist[u][v1] <= 8 && ctx.dist[u][v1] < rem && ctx.dist[u][v1] < d1) { d1 = ctx.dist[u][v1]; u1 = u; }
                            if (ctx.dist[u][v2] <= 8 && ctx.dist[u][v2] < rem && ctx.dist[u][v2] < d2) { d2 = ctx.dist[u][v2]; u2 = u; }
                        }
                    }
                    if (u1 < 0 || u2 < 0) continue;
                    if (ctx.tl[v1][d1].owner != opp || ctx.tl[v2][d2].owner != opp) continue;
                    int union_def = ctx.tl[v1][d1].troops + ctx.tl[v2][d2].troops + 8;
                    for (int e = 0; e < n; ++e) {
                        if (e == v1 || e == v2 || fs.owner[e] != opp) continue;
                        int r1 = (ctx.dist[e][v1] <= d1 - 1) ? (fs.troops[e] + (d1 - 1 - ctx.dist[e][v1]) * fs.growth[e]) : 0;
                        int r2 = (ctx.dist[e][v2] <= d2 - 1) ? (fs.troops[e] + (d2 - 1 - ctx.dist[e][v2]) * fs.growth[e]) : 0;
                        union_def += std::max(r1, r2);
                    }
                    int cap1 = (ctx.my_total > ctx.en_total * 1.1) ? avail_combat[u1] : avail_safe[u1];
                    int cap2 = (ctx.my_total > ctx.en_total * 1.1) ? avail_combat[u2] : avail_safe[u2];
                    int extra = union_def - ctx.tl[v1][d1].troops - ctx.tl[v2][d2].troops;
                    int need1 = ctx.tl[v1][d1].troops + extra / 2 + 2;
                    int need2 = union_def - need1;
                    if (u1 == u2) {
                        if (cap1 >= union_def && counter_safe(u1, v1, union_def)) {
                            double sc = (double)(2.0 * (fs.growth[v1] + fs.growth[v2]) * std::min(rem - std::max(d1, d2), 45)) / (union_def + 10.0);
                            if (sc > best_fork_sc) { best_fork_sc = sc; best_v1 = v1; best_v2 = v2; fc1 = {u1, need1}; fc2 = {u1, need2}; }
                        }
                    } else {
                        if (cap1 >= need1 && cap2 >= need2 && counter_safe(u1, v1, need1) && counter_safe(u2, v2, need2)) {
                            double sc = (double)(2.0 * (fs.growth[v1] + fs.growth[v2]) * std::min(rem - std::max(d1, d2), 45)) / (union_def + 10.0);
                            if (sc > best_fork_sc) { best_fork_sc = sc; best_v1 = v1; best_v2 = v2; fc1 = {u1, need1}; fc2 = {u2, need2}; }
                        }
                    }
                }
            }
            if (best_v1 >= 0) {
                targeted[best_v1] = targeted[best_v2] = true;
                emit(fc1.first, best_v1, fc1.second);
                emit(fc2.first, best_v2, fc2.second);
                launched_fork = true;
            }
        }

        // 7. Coordinated multi-source strike
        if (!launched_fork && cfg.allow_strikes) {
            int best_v = -1;
            double best_sc = 0.45;
            std::pair<int, int> best_cmds[MAX_N];
            int best_ccnt = 0;
            for (int v = 0; v < n; ++v) {
                if (fs.owner[v] != opp || targeted[v]) continue;
                std::pair<int, int> srcs[MAX_N];
                int scnt = 0;
                for (int u = 0; u < n; ++u) {
                    if (fs.owner[u] == who && !doomed[u] && ctx.dist[u][v] < rem) {
                        int use_u = (fs.growth[v] >= 3 || ctx.my_total > ctx.en_total * 1.15) ? avail_combat[u] : avail_safe[u];
                        if (use_u >= 5) srcs[scnt++] = {ctx.dist[u][v], u};
                    }
                }
                if (scnt < 2) continue;
                std::sort(srcs, srcs + scnt);
                int accum = 0;
                for (int k_idx = 0; k_idx < scnt; ++k_idx) {
                    int d_max = srcs[k_idx].first;
                    if (d_max > 10 || d_max >= rem || d_max >= ctx.h) break;
                    int u_cur = srcs[k_idx].second;
                    int use_u = (fs.growth[v] >= 3 || ctx.my_total > ctx.en_total * 1.15) ? avail_combat[u_cur] : avail_safe[u_cur];
                    accum += use_u;
                    if (k_idx == 0) continue;
                    if (ctx.tl[v][d_max].owner != opp) continue;
                    int enemy_def = ctx.enemy_react_def(v, d_max, 0, true);
                    int margin = (ctx.my_total > ctx.en_total * 1.15 + 30 || ctx.my_growth < ctx.en_growth) ? std::max(2, cfg.strike_margin - 2) : cfg.strike_margin;
                    int need_total = enemy_def + margin;
                    if (accum > need_total) {
                        bool safe = true;
                        int left = need_total;
                        std::pair<int, int> cmds[MAX_N];
                        int ccnt = 0;
                        for (int j = 0; j <= k_idx && left > 0; ++j) {
                            int u = srcs[j].second;
                            int cap = (fs.growth[v] >= 3 || ctx.my_total > ctx.en_total * 1.15) ? avail_combat[u] : avail_safe[u];
                            int take = std::min(left, cap);
                            if (!counter_safe(u, v, take) && ctx.my_total <= ctx.en_total * 1.2) { safe = false; break; }
                            cmds[ccnt++] = {u, take};
                            left -= take;
                        }
                        if (!safe) continue;
                        double sc = (double)(2.0 * fs.growth[v] * std::min(rem - d_max, 50)) / (need_total + 10.0);
                        if (sc > best_sc) {
                            best_sc = sc; best_v = v; best_ccnt = ccnt;
                            for (int j = 0; j < ccnt; ++j) best_cmds[j] = cmds[j];
                        }
                        break;
                    }
                }
            }
            if (best_v >= 0) {
                targeted[best_v] = true;
                for (int j = 0; j < best_ccnt; ++j) emit(best_cmds[j].first, best_v, best_cmds[j].second);
            }
        }
    }

    // 8. Endgame snipe / raid
    if (rem <= 12 && rem >= 3 && (ctx.my_total <= ctx.en_total + 40 || cfg.end_raid)) {
        struct EndShot { int u, v, need; double sc; };
        EndShot shots[MAX_N * 4];
        int sh_cnt = 0;
        for (int v = 0; v < n; ++v) {
            if (fs.owner[v] != opp || targeted[v]) continue;
            for (int u = 0; u < n; ++u) {
                if (fs.owner[u] != who || doomed[u]) continue;
                int d = ctx.dist[u][v];
                if (d >= rem || d > 8) continue;
                int cap_u = (ctx.enemy_dist[u] >= rem || cfg.end_raid) ? avail_combat[u] : avail_safe[u];
                if (cap_u <= 0) continue;
                int need = ctx.get_need(v, d, 0);
                if (need > 0 && need <= cap_u) {
                    int send = need + std::min(2, cap_u - need);
                    double swing = 2.0 * fs.growth[v] * (rem - d);
                    if (swing >= 8.0 && sh_cnt < MAX_N * 4) {
                        shots[sh_cnt++] = {u, v, send, swing / (send + 4.0) + swing * 0.05};
                    }
                }
            }
        }
        std::sort(shots, shots + sh_cnt, [](const EndShot& a, const EndShot& b) { return a.sc > b.sc; });
        for (int i = 0; i < sh_cnt; ++i) {
            int v = shots[i].v, u = shots[i].u;
            if (targeted[v]) continue;
            int cap_u = (ctx.enemy_dist[u] >= rem || cfg.end_raid) ? avail_combat[u] : avail_safe[u];
            if (cap_u >= shots[i].need) {
                emit(u, v, shots[i].need);
                targeted[v] = true;
            }
        }
    }

    // 9. Safe forward pool shift & rear-to-front consolidation (skip 1-troop long drips)
    if (cfg.pool_front_shift) {
        int main_hub = -1, best_h_sc = -1;
        for (int h = 0; h < n; ++h) {
            if (fs.owner[h] == who && !doomed[h] && ctx.enemy_dist[h] <= ctx.min_our_enemy_dist + 1) {
                int sc = cur_troops[h] - ctx.enemy_dist[h] * 20;
                if (sc > best_h_sc) { best_h_sc = sc; main_hub = h; }
            }
        }
        if (main_hub >= 0) {
            for (int u = 0; u < n; ++u) {
                if (u != main_hub && fs.owner[u] == who && !doomed[u] && avail_safe[u] >= 15 &&
                    ctx.enemy_dist[main_hub] <= ctx.enemy_dist[u] &&
                    ctx.dist[u][main_hub] <= 5 && ctx.dist[u][main_hub] < rem) {
                    emit(u, main_hub, avail_safe[u]);
                }
            }
        }
    }

    for (int u = 0; u < n; ++u) {
        if (fs.owner[u] != who || doomed[u] || avail_safe[u] <= 0) continue;
        if (stage_hub >= 0 && u != stage_hub && is_rear[u] && ctx.dist[u][stage_hub] <= 5) {
            emit(u, stage_hub, avail_safe[u]);
            continue;
        }
        if (ctx.enemy_dist[u] <= ctx.min_our_enemy_dist + 1) continue;
        int best_hub = -1;
        double best_sc = -1e9;
        for (int h = 0; h < n; ++h) {
            if (h == u || fs.owner[h] != who || doomed[h]) continue;
            if (ctx.enemy_dist[h] >= ctx.enemy_dist[u]) continue;
            if (ctx.dist[u][h] + ctx.enemy_dist[h] > ctx.enemy_dist[u] + 3) continue;
            if (ctx.dist[u][h] >= rem) continue;
            double need_bonus = (ctx.en_inf[h] > ctx.my_inf[h]) ? 12.0 : 0.0;
            double sc = -ctx.dist[u][h] * 2.0 - ctx.enemy_dist[h] * 3.0 + std::min(15.0, ctx.en_inf[h] * 0.05) + need_bonus;
            if (sc > best_sc) { best_sc = sc; best_hub = h; }
        }
        if (best_hub >= 0) {
            if (ctx.dist[u][best_hub] >= 5 && avail_safe[u] < 2) continue;
            emit(u, best_hub, avail_safe[u]);
        }
    }

    return ocnt;
}

/** Tracks enemy dispatch aggression, neutral expansion rate, and passivity across turns. */
struct OppTracker {
    bool has_prev = false;
    State prev_state;
    double aggro = 0.5;
    double expand_rate = 0.5;
    int passive_turns = 0;

    void reset() { has_prev = false; aggro = 0.5; expand_rate = 0.5; passive_turns = 0; }

    void update(const State& s) {
        if (s.turn <= 1) { reset(); return; }
        if (!has_prev) return;
        int n = (int)s.nodes.size();
        long long opp_kept = 0, opp_spent_atk = 0, opp_spent_neu = 0;
        for (int i = 0; i < n; ++i) if (prev_state.nodes[i].owner == 2) opp_kept += prev_state.nodes[i].troops;
        for (const auto& f : s.fleets) {
            if (f.owner != 2) continue;
            int d = s.dist[f.from][f.to];
            if (f.turns_left == d - 1) {
                int tgt_own = prev_state.nodes[f.to].owner;
                if (tgt_own == 1) opp_spent_atk += f.troops;
                else if (tgt_own == 0) opp_spent_neu += f.troops;
            }
        }
        if (opp_spent_atk == 0 && opp_spent_neu == 0) ++passive_turns;
        else passive_turns = 0;
        double atk_r = (opp_kept > 0) ? std::min(1.0, (double)opp_spent_atk / (opp_kept * 0.5 + 20.0)) : 0.0;
        double neu_r = (opp_kept > 0) ? std::min(1.0, (double)opp_spent_neu / (opp_kept * 0.5 + 20.0)) : 0.0;
        aggro = 0.75 * aggro + 0.25 * atk_r;
        expand_rate = 0.75 * expand_rate + 0.25 * neu_r;
    }

    void record(const State& s) { has_prev = true; prev_state = s; }
};

inline double evaluate_fast_state(const FastState& fs, int root_turn, double max_wg) {
    int res = fs.check_result();
    if (res == 1) return 1e6 - (fs.turn - root_turn) * 100.0;
    if (res == 2) return -1e6 + (fs.turn - root_turn) * 100.0;
    if (res == 3) return 0.0;

    int t1 = fs.in_flight[1], t2 = fs.in_flight[2];
    int g1 = 0, g2 = 0, c1 = 0, c2 = 0;
    for (int i = 0; i < fs.n; ++i) {
        if (fs.owner[i] == 1) { t1 += fs.troops[i]; g1 += fs.growth[i]; ++c1; }
        else if (fs.owner[i] == 2) { t2 += fs.troops[i]; g2 += fs.growth[i]; ++c2; }
    }
    int rem_after = std::max(0, fs.max_turns - fs.turn + 1);
    double w_g = std::min(max_wg, 0.75 * rem_after);
    return (double)(t1 - t2) + w_g * (double)(g1 - g2) + 2.5 * (double)(c1 - c2);
}

/** Plays out one full-horizon heuristic simulation from Turn 0 decisions. */
inline double run_rollout(
    const State& s,
    const int dmat[MAX_N][MAX_N],
    const std::vector<Order>& my_t0,
    const std::vector<Order>& opp_t0,
    const HeurCfg& my_cfg,
    const HeurCfg& opp_cfg,
    int horizon,
    double max_wg,
    const Clock::time_point* deadline
) {
    FastState fs;
    fs.init(s);
    for (const auto& o : my_t0) fs.add_order(1, o.from, o.to, o.troops, s.dist);
    for (const auto& o : opp_t0) fs.add_order(2, o.from, o.to, o.troops, s.dist);
    fs.step_turn();
    if (fs.check_result() != 0) return evaluate_fast_state(fs, s.turn, max_wg);

    FastCtx ctx;
    FastOrder ob[128], ob2[128];
    for (int step = 1; step < horizon; ++step) {
        if (deadline && (step & 3) == 0 && Clock::now() > *deadline) break;
        ctx.init(fs, 1, dmat);
        int mc = decide_heur(ctx, my_cfg, ob);
        ctx.init(fs, 2, dmat);
        int oc = decide_heur(ctx, opp_cfg, ob2);
        for (int i = 0; i < mc; ++i) fs.add_order(1, ob[i].from, ob[i].to, ob[i].troops, s.dist);
        for (int i = 0; i < oc; ++i) fs.add_order(2, ob2[i].from, ob2[i].to, ob2[i].troops, s.dist);
        fs.step_turn();
        if (fs.check_result() != 0) break;
    }
    return evaluate_fast_state(fs, s.turn, max_wg);
}

inline void sort_orders(std::vector<Order>& cand) {
    std::sort(cand.begin(), cand.end(), [](const Order& a, const Order& b) {
        if (a.from != b.from) return a.from < b.from;
        if (a.to != b.to) return a.to < b.to;
        return a.troops < b.troops;
    });
}

inline bool same_orders(const std::vector<Order>& a, const std::vector<Order>& b) {
    if (a.size() != b.size()) return false;
    for (size_t i = 0; i < a.size(); ++i) {
        if (a[i].from != b[i].from || a[i].to != b[i].to || a[i].troops != b[i].troops) return false;
    }
    return true;
}

/** Persistent per-game decision engine combining knapsack Turn-1 and rollout policy search. */
struct SiegeBot {
    OppTracker opp;

    static void fill_dmat(const State& s, int dmat[MAX_N][MAX_N]) {
        int n = std::min((int)s.nodes.size(), MAX_N);
        for (int i = 0; i < n; ++i)
            for (int j = 0; j < n; ++j)
                dmat[i][j] = s.dist[i][j];
    }

    static std::vector<Order> to_vec(const FastOrder* ob, int cnt) {
        std::vector<Order> v;
        v.reserve(cnt);
        for (int i = 0; i < cnt; ++i) v.push_back({ob[i].from, ob[i].to, ob[i].troops});
        return v;
    }

    std::vector<Order> decide_turn1(const State& s, const int dmat[MAX_N][MAX_N]) {
        auto t_start = Clock::now();
        auto deadline = t_start + std::chrono::milliseconds(180);
        opp.reset();

        FastState fs;
        fs.init(s);
        FastCtx ctx;
        ctx.init(fs, 1, dmat);

        const int n = ctx.n;
        int my_home = -1, en_home = -1;
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner == 1 && my_home < 0) my_home = i;
            if (s.nodes[i].owner == 2 && en_home < 0) en_home = i;
        }
        HeurCfg cfg_base;
        FastOrder ob_base[128];
        if (my_home < 0 || en_home < 0) {
            return to_vec(ob_base, decide_heur(ctx, cfg_base, ob_base));
        }

        auto base_t1 = to_vec(ob_base, decide_heur(ctx, cfg_base, ob_base));
        sort_orders(base_t1);

        const int cap = s.nodes[my_home].troops;
        struct Item { int node, cost, dist, enemy_d; double rough, safe_roi; };
        std::vector<Item> items;
        for (int v = 0; v < n; ++v) {
            if (s.nodes[v].owner != 0) continue;
            int d0 = s.dist[my_home][v], d1 = s.dist[en_home][v];
            if (d0 >= s.max_turns || d1 < d0) continue;
            int cost = s.nodes[v].troops + 1 + (d1 == d0 ? std::min(4, s.nodes[v].growth) : 0);
            if (cost > cap) continue;
            double safety_pen = (d0 >= 9 && d1 <= d0 + 3) ? 0.55 : 1.0;
            double rough = safety_pen * ((36.0 - d0) * s.nodes[v].growth) - s.nodes[v].troops;
            if (rough > 0 || (s.nodes[v].growth >= 4 && s.nodes[v].troops <= 45)) {
                items.push_back({v, cost, d0, d1, rough, rough / (cost + 6.0)});
            }
        }
        std::sort(items.begin(), items.end(), [](const Item& a, const Item& b) {
            return a.safe_roi > b.safe_roi;
        });
        if (items.size() > 9u) items.resize(9u);

        struct Sub { std::vector<Order> o; double est; double roi_sum; };
        std::vector<Sub> raw_subs;
        int m = (int)items.size();
        for (int mask = 0; mask < (1 << m); ++mask) {
            int sum = 0;
            double est = 0, roi_sum = 0;
            std::vector<Order> o;
            for (int i = 0; i < m; ++i) {
                if (mask & (1 << i)) {
                    sum += items[i].cost;
                    if (sum > cap) break;
                    est += items[i].rough;
                    roi_sum += items[i].safe_roi;
                    o.push_back({my_home, items[i].node, items[i].cost});
                }
            }
            if (sum <= cap) raw_subs.push_back({std::move(o), est, roi_sum});
        }

        std::vector<std::vector<Order>> cand_subs;
        auto push_unique = [&](std::vector<Order>&& o) {
            sort_orders(o);
            for (const auto& ex : cand_subs) if (same_orders(ex, o)) return;
            cand_subs.push_back(std::move(o));
        };

        push_unique(std::move(base_t1));
        std::sort(raw_subs.begin(), raw_subs.end(), [](const Sub& a, const Sub& b) { return a.est > b.est; });
        for (int i = 0; i < std::min((int)raw_subs.size(), 14); ++i) push_unique(std::vector<Order>(raw_subs[i].o));
        std::sort(raw_subs.begin(), raw_subs.end(), [](const Sub& a, const Sub& b) { return a.roi_sum > b.roi_sum; });
        for (int i = 0; i < std::min((int)raw_subs.size(), 12); ++i) push_unique(std::vector<Order>(raw_subs[i].o));
        if (cand_subs.size() > 30u) cand_subs.resize(30u);

        FastCtx opp_ctx;
        opp_ctx.init(fs, 2, dmat);
        auto opp_base = to_vec(ob_base, decide_heur(opp_ctx, cfg_base, ob_base));

        std::vector<Order> opp_knap, opp_fast;
        int opp_cap = s.nodes[en_home].troops;
        std::vector<Item> opp_items;
        for (int v = 0; v < n; ++v) {
            if (s.nodes[v].owner != 0) continue;
            int d1 = s.dist[en_home][v], d0 = s.dist[my_home][v];
            if (d0 < d1) continue;
            int cost = s.nodes[v].troops + 1 + (d1 == d0 ? std::min(4, s.nodes[v].growth) : 0);
            double safety_pen = (d1 >= 9 && d0 <= d1 + 3) ? 0.55 : 1.0;
            double rough = safety_pen * ((36.0 - d1) * s.nodes[v].growth) - s.nodes[v].troops;
            if (rough > 0) opp_items.push_back({v, cost, d1, d0, rough, rough / (cost + 6.0)});
        }
        std::sort(opp_items.begin(), opp_items.end(), [](const Item& a, const Item& b) { return a.safe_roi > b.safe_roi; });
        int c1 = opp_cap, c2 = opp_cap;
        for (const auto& it : opp_items) {
            if (it.cost <= c1) { opp_knap.push_back({en_home, it.node, it.cost}); c1 -= it.cost; }
            if (it.dist <= 8 && it.cost <= c2) { opp_fast.push_back({en_home, it.node, it.cost}); c2 -= it.cost; }
        }

        HeurCfg r_my = cfg_base, r_op_base = cfg_base, r_op_sharp = cfg_base, r_op_agg = cfg_base;
        r_op_sharp.deter_pct = 0.50;
        r_op_sharp.strike_margin = 3;
        r_op_sharp.early_econ_h = 34;

        r_op_agg.deter_pct = 0.44;
        r_op_agg.backup_pct = 0.54;
        r_op_agg.early_econ_h = 24;
        r_op_agg.mid_econ_h = 32;
        r_op_agg.strike_margin = 2;
        r_op_agg.rear_stage_enable = false;
        auto opp_agg = to_vec(ob_base, decide_heur(opp_ctx, r_op_agg, ob_base));
        r_op_agg.allow_slow_neutrals = false;

        int horizon = std::min(30, ctx.rem);
        int best_idx = 0;
        double best_sc = -1e18;
        for (int i = 0; i < (int)cand_subs.size(); ++i) {
            if (i > 0 && Clock::now() > deadline) break;
            double s1 = run_rollout(s, dmat, cand_subs[i], opp_base, r_my, r_op_base, horizon, 32.0, &deadline);
            double s2 = run_rollout(s, dmat, cand_subs[i], opp_knap, r_my, r_op_base, horizon, 32.0, &deadline);
            double s3 = run_rollout(s, dmat, cand_subs[i], opp_fast, r_my, r_op_sharp, horizon, 32.0, &deadline);
            double s4 = run_rollout(s, dmat, cand_subs[i], opp_agg, r_my, r_op_agg, horizon, 32.0, &deadline);
            double mn = std::min({s1, s2, s3, s4});
            double avg = 0.25 * (s1 + s2 + s3 + s4);
            double sc = 0.40 * mn + 0.60 * avg + (i == 0 ? 5.0 : 0.0);
            if (sc > best_sc) { best_sc = sc; best_idx = i; }
        }
        opp.record(s);
        return cand_subs[best_idx];
    }

    std::vector<Order> decide(const State& s) {
        if (s.nodes.empty()) return {};
        int dmat[MAX_N][MAX_N]{};
        fill_dmat(s, dmat);
        if (s.turn == 1) return decide_turn1(s, dmat);
        opp.update(s);

        auto t_start = Clock::now();
        auto soft_deadline = t_start + std::chrono::milliseconds(12);
        auto hard_deadline = t_start + std::chrono::milliseconds(18);

        FastState fs;
        fs.init(s);
        FastCtx ctx;
        ctx.init(fs, 1, dmat);
        if (ctx.rem <= 1) return {};

        std::vector<std::vector<Order>> candidates;
        std::vector<HeurCfg> cand_cfgs;
        auto add_unique = [&](std::vector<Order>&& cand, const HeurCfg& cfg) {
            sort_orders(cand);
            for (const auto& ex : candidates) if (same_orders(ex, cand)) return;
            candidates.push_back(std::move(cand));
            cand_cfgs.push_back(cfg);
        };

        FastOrder ob[128];
        HeurCfg cfg_base;
        if (opp.passive_turns >= 8) cfg_base.safe_stalemate_neu = true;
        auto base_plan = to_vec(ob, decide_heur(ctx, cfg_base, ob));
        add_unique(std::vector<Order>(base_plan), cfg_base);

        HeurCfg cfg_v5 = cfg_base;
        cfg_v5.rear_stage_enable = false;
        add_unique(to_vec(ob, decide_heur(ctx, cfg_v5, ob)), cfg_v5);

        HeurCfg cfg_cons = cfg_base;
        cfg_cons.deter_pct = 0.72;
        cfg_cons.backup_pct = 0.34;
        cfg_cons.early_econ_h = 26;
        cfg_cons.mid_econ_h = 34;
        cfg_cons.allow_forks = false;
        add_unique(to_vec(ob, decide_heur(ctx, cfg_cons, ob)), cfg_cons);

        HeurCfg cfg_econ = cfg_base;
        cfg_econ.deter_pct = 0.50;
        cfg_econ.backup_pct = 0.52;
        cfg_econ.early_econ_h = 36;
        cfg_econ.mid_econ_h = 58;
        add_unique(to_vec(ob, decide_heur(ctx, cfg_econ, ob)), cfg_econ);

        HeurCfg cfg_mil = cfg_base;
        cfg_mil.allow_slow_neutrals = false;
        cfg_mil.deter_pct = 0.52;
        cfg_mil.strike_margin = 3;
        cfg_mil.rear_stage_enable = false;
        add_unique(to_vec(ob, decide_heur(ctx, cfg_mil, ob)), cfg_mil);

        if (s.turn >= 25) {
            HeurCfg cfg_pool = cfg_base;
            cfg_pool.pool_front_shift = true;
            add_unique(to_vec(ob, decide_heur(ctx, cfg_pool, ob)), cfg_pool);
        }

        HeurCfg cfg_agg = cfg_base;
        cfg_agg.deter_pct = 0.46;
        cfg_agg.backup_pct = 0.54;
        cfg_agg.early_econ_h = 26;
        cfg_agg.mid_econ_h = 34;
        cfg_agg.strike_margin = 3;
        cfg_agg.rear_stage_enable = false;
        cfg_agg.pool_front_shift = (s.turn >= 18);
        add_unique(to_vec(ob, decide_heur(ctx, cfg_agg, ob)), cfg_agg);

        if (s.turn >= 18) {
            HeurCfg cfg_fort = cfg_base;
            cfg_fort.deter_pct = 0.66;
            cfg_fort.mid_econ_h = 38;
            cfg_fort.pool_front_shift = true;
            add_unique(to_vec(ob, decide_heur(ctx, cfg_fort, ob)), cfg_fort);
        }

        if (ctx.rem <= 15 && ctx.rem >= 4) {
            HeurCfg cfg_end = cfg_base;
            cfg_end.end_raid = true;
            add_unique(to_vec(ob, decide_heur(ctx, cfg_end, ob)), cfg_end);
        }

        HeurCfg cfg_hold = cfg_base;
        cfg_hold.hold_only = true;
        add_unique(to_vec(ob, decide_heur(ctx, cfg_hold, ob)), cfg_hold);

        for (const auto& o : base_plan) {
            if (o.to >= 0 && o.to < ctx.n && s.nodes[o.to].owner != 1 && o.troops >= 10) {
                HeurCfg cfg_skip = cfg_base;
                cfg_skip.forbid_target = o.to;
                add_unique(to_vec(ob, decide_heur(ctx, cfg_skip, ob)), cfg_skip);
                break;
            }
        }

        if (s.turn >= 12) {
            std::vector<std::pair<double, int>> en_targets;
            for (int v = 0; v < ctx.n; ++v) {
                if (s.nodes[v].owner == 2) {
                    double sc = (double)s.nodes[v].growth / (s.nodes[v].troops + 15.0) - 0.05 * ctx.my_dist[v];
                    en_targets.push_back({sc, v});
                }
            }
            std::sort(en_targets.begin(), en_targets.end(), std::greater<>());
            for (int i = 0; i < std::min(2, (int)en_targets.size()); ++i) {
                HeurCfg cfg_atk = cfg_base;
                cfg_atk.force_strike_target = en_targets[i].second;
                add_unique(to_vec(ob, decide_heur(ctx, cfg_atk, ob)), cfg_atk);
                if (i == 0) {
                    HeurCfg cfg_wave = cfg_atk;
                    cfg_wave.force_sync_wave = true;
                    add_unique(to_vec(ob, decide_heur(ctx, cfg_wave, ob)), cfg_wave);
                }
            }
        }

        if (candidates.size() == 1) {
            opp.record(s);
            return candidates[0];
        }

        int horizon = std::min(14, ctx.rem);
        HeurCfg r_opp_adapt = cfg_base, r_opp_sharp = cfg_base;
        if (opp.passive_turns >= 6) {
            r_opp_adapt.deter_pct = 0.68;
            r_opp_adapt.allow_strikes = true;
            r_opp_adapt.allow_forks = false;
            r_opp_adapt.mid_econ_h = 40;
        } else {
            r_opp_adapt.deter_pct = 0.54 + 0.14 * (1.0 - opp.aggro);
            r_opp_adapt.mid_econ_h = (opp.expand_rate > 0.6) ? 50 : 38;
        }
        r_opp_sharp.deter_pct = (opp.aggro >= 0.35) ? 0.45 : 0.50;
        r_opp_sharp.strike_margin = 2;
        if (s.turn >= 20) r_opp_sharp.pool_front_shift = true;

        FastCtx opp_ctx;
        opp_ctx.init(fs, 2, dmat);
        auto opp_t0_adapt = to_vec(ob, decide_heur(opp_ctx, r_opp_adapt, ob));
        auto opp_t0_sharp = to_vec(ob, decide_heur(opp_ctx, r_opp_sharp, ob));

        int best_idx = 0;
        double best_score = -1e18;
        for (int i = 0; i < (int)candidates.size(); ++i) {
            if (i > 0 && Clock::now() > soft_deadline) break;
            HeurCfg roll_my = cand_cfgs[i];
            roll_my.force_strike_target = -1;
            roll_my.force_sync_wave = false;
            roll_my.forbid_target = -1;
            roll_my.hold_only = false;

            double sc_a = run_rollout(s, dmat, candidates[i], opp_t0_adapt, roll_my, r_opp_adapt, horizon, 18.0, &hard_deadline);
            double sc_s = (Clock::now() <= hard_deadline)
                ? run_rollout(s, dmat, candidates[i], opp_t0_sharp, roll_my, r_opp_sharp, horizon, 18.0, &hard_deadline)
                : sc_a;

            double mean_sc = 0.55 * sc_a + 0.45 * sc_s;
            double total_sc = 0.25 * std::min(sc_a, sc_s) + 0.75 * mean_sc;
            if (i == 0) total_sc += 2.0;
            if (total_sc > best_score) {
                best_score = total_sc;
                best_idx = i;
            }
        }

        opp.record(s);
        return candidates[best_idx];
    }
};

} // namespace

std::vector<Order> decide(const State& s) {
    static SiegeBot bot;
    return bot.decide(s);
}
