#include "engine.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

namespace {

constexpr int MAX_N = 24;
constexpr int MAX_H = 22;

struct NodeTimeline {
    std::array<int, MAX_H + 1> owner{};
    std::array<int, MAX_H + 1> troops{};
    std::array<std::array<int, 3>, MAX_H + 1> arr{}; // arriving fleets at tau=1..MAX_H
};

NodeTimeline build_timeline(const State& s, int v) {
    NodeTimeline tl;
    tl.owner[0] = s.nodes[v].owner;
    tl.troops[0] = s.nodes[v].troops;
    for (const auto& f : s.fleets) {
        if (f.to == v && f.turns_left >= 1 && f.turns_left <= MAX_H) {
            tl.arr[f.turns_left][f.owner] += f.troops;
        }
    }
    return tl;
}

void resolve_step(int& owner, int& troops, int growth, const std::array<int, 3>& arr) {
    if (owner != 0) troops += growth;
    int sums[3] = {0, 0, 0};
    bool part[3] = {false, false, false};
    sums[owner] = troops;
    part[owner] = true;
    bool any_fleet = false;
    for (int p = 1; p <= 2; ++p) {
        if (arr[p] > 0) {
            sums[p] += arr[p];
            part[p] = true;
            any_fleet = true;
        }
    }
    if (!any_fleet) return;
    int best_p = 0, best_v = -1, sec_v = -1;
    bool tie = false;
    for (int p = 0; p < 3; ++p) {
        if (!part[p]) continue;
        if (sums[p] > best_v) {
            sec_v = best_v;
            best_v = sums[p];
            best_p = p;
            tie = false;
        } else if (sums[p] == best_v) {
            tie = true;
        } else if (sums[p] > sec_v) {
            sec_v = sums[p];
        }
    }
    if (tie) {
        troops = 0;
    } else {
        owner = best_p;
        troops = (sec_v < 0) ? best_v : (best_v - sec_v);
    }
}

void simulate_timeline(NodeTimeline& tl, int growth, int horizon) {
    int owner = tl.owner[0];
    int troops = tl.troops[0];
    for (int t = 1; t <= horizon; ++t) {
        resolve_step(owner, troops, growth, tl.arr[t]);
        tl.owner[t] = owner;
        tl.troops[t] = troops;
    }
}

// Check if we own node v for all t in [check_from, horizon] with `send_from_zero` troops removed
// and `extra_mine` arriving at `extra_t`.
bool hold_check(const NodeTimeline& tl, int growth, int horizon, int send_out, int extra_t, int extra_mine, int check_from, bool require_capture) {
    int owner = tl.owner[0];
    int troops = tl.troops[0] - send_out;
    if (troops < 0) return false;
    for (int t = 1; t <= horizon; ++t) {
        std::array<int, 3> a = tl.arr[t];
        if (t == extra_t) a[1] += extra_mine;
        resolve_step(owner, troops, growth, a);
        if (t >= check_from) {
            if (owner != 1) return false;
            if (require_capture && t == check_from && troops < 0) return false;
        }
    }
    return true;
}

int min_troops_to_hold(const NodeTimeline& tl, int growth, int horizon, int send_out) {
    // Returns max extra troops needed at t=0 (equivalent to leaving more garrison)
    int lo = 0, hi = tl.troops[0];
    // Actually we want max send_out in [0, troops[0]] such that owner stays 1 for all t in [1..horizon]
    auto ok = [&](int send) {
        int owner = tl.owner[0];
        int troops = tl.troops[0] - send;
        for (int t = 1; t <= horizon; ++t) {
            resolve_step(owner, troops, growth, tl.arr[t]);
            if (owner != 1) return false;
        }
        return true;
    };
    if (!ok(0)) return -1; // cannot hold with current garrison alone
    lo = 0; hi = tl.troops[0];
    while (lo < hi) {
        int mid = (lo + hi + 1) / 2;
        if (ok(mid)) lo = mid;
        else hi = mid - 1;
    }
    return lo;
}

int min_troops_to_capture_at(const NodeTimeline& tl, int growth, int horizon, int arrive_t) {
    if (tl.owner[arrive_t] == 1 && hold_check(tl, growth, horizon, 0, arrive_t, 0, arrive_t, true)) {
        return 0;
    }
    int hi = 1;
    while (hi <= 20000 && !hold_check(tl, growth, horizon, 0, arrive_t, hi, arrive_t, true)) {
        hi *= 2;
    }
    if (hi > 20000) return 1000000;
    int lo = hi / 2;
    while (lo < hi) {
        int mid = (lo + hi) / 2;
        if (hold_check(tl, growth, horizon, 0, arrive_t, mid, arrive_t, true)) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}

std::vector<Order> sanitize_orders(const State& s, const std::vector<std::vector<int>>& mat) {
    int n = (int)s.nodes.size();
    std::vector<Order> out;
    out.reserve(64);
    for (int i = 0; i < n; ++i) {
        if (s.nodes[i].owner != 1) continue;
        int rem = s.nodes[i].troops;
        for (int j = 0; j < n; ++j) {
            if (i == j) continue;
            int t = mat[i][j];
            if (t <= 0) continue;
            if (t > rem) t = rem;
            if (t <= 0) continue;
            out.push_back({i, j, t});
            rem -= t;
            if (out.size() >= 1000) return out;
        }
    }
    return out;
}

} // namespace

std::vector<Order> decide(const State& s) {
    const int n = (int)s.nodes.size();
    const int rem_turns = s.max_turns - s.turn + 1;
    if (rem_turns <= 2) return {}; // min dist is 2, nothing arrives before end

    const int horizon = std::min(MAX_H, std::max(1, rem_turns));
    std::vector<NodeTimeline> tls(n);
    for (int i = 0; i < n; ++i) {
        tls[i] = build_timeline(s, i);
        simulate_timeline(tls[i], s.nodes[i].growth, horizon);
    }

    std::vector<std::vector<int>> mat(n, std::vector<int>(n, 0));
    std::vector<int> avail(n, 0);
    std::vector<int> need_def(n, 0);

    for (int i = 0; i < n; ++i) {
        if (s.nodes[i].owner != 1) continue;
        int sendable = min_troops_to_hold(tls[i], s.nodes[i].growth, horizon, 0);
        if (sendable >= 0) {
            avail[i] = sendable;
        } else {
            avail[i] = 0;
            need_def[i] = 1;
        }
    }

    // 1. Defend friendly nodes that are currently projected to fall.
    struct DefTask { int v; int earliest_loss; int urgency; };
    std::vector<DefTask> defs;
    for (int i = 0; i < n; ++i) {
        if (need_def[i]) {
            int lt = 1;
            while (lt <= horizon && tls[i].owner[lt] == 1) ++lt;
            defs.push_back({i, lt, s.nodes[i].growth * 10 - lt});
        }
    }
    std::sort(defs.begin(), defs.end(), [](const DefTask& a, const DefTask& b) {
        return a.urgency > b.urgency;
    });

    for (const auto& d : defs) {
        int v = d.v;
        // Find minimum reinforcements from reachable friendly nodes arriving at or before earliest_loss
        std::vector<int> helpers;
        for (int u = 0; u < n; ++u) {
            if (u == v || s.nodes[u].owner != 1 || avail[u] <= 0) continue;
            if (s.dist[u][v] <= d.earliest_loss) helpers.push_back(u);
        }
        std::sort(helpers.begin(), helpers.end(), [&](int a, int b) {
            return s.dist[a][v] < s.dist[b][v];
        });
        int total_helper = 0;
        for (int u : helpers) total_helper += avail[u];
        // Test if all helpers arriving at d.earliest_loss (or their actual dist) can save v
        NodeTimeline test_tl = tls[v];
        int sent_sum = 0;
        std::vector<std::pair<int, int>> plan;
        bool saved = false;
        for (int u : helpers) {
            int dist = s.dist[u][v];
            int give = avail[u];
            // Try binary search how much we need from u
            int lo = 1, hi = give;
            auto works = [&](int x) {
                NodeTimeline tmp = test_tl;
                tmp.arr[dist][1] += x;
                int owner = tmp.owner[0], troops = tmp.troops[0];
                for (int t = 1; t <= horizon; ++t) {
                    resolve_step(owner, troops, s.nodes[v].growth, tmp.arr[t]);
                    if (owner != 1) return false;
                }
                return true;
            };
            if (works(give)) {
                while (lo < hi) {
                    int mid = (lo + hi) / 2;
                    if (works(mid)) hi = mid;
                    else lo = mid + 1;
                }
                plan.push_back({u, lo});
                test_tl.arr[dist][1] += lo;
                saved = true;
                break;
            } else {
                plan.push_back({u, give});
                test_tl.arr[dist][1] += give;
                sent_sum += give;
            }
        }
        if (saved) {
            for (auto [u, amt] : plan) {
                mat[u][v] += amt;
                avail[u] -= amt;
                tls[v].arr[s.dist[u][v]][1] += amt;
            }
            simulate_timeline(tls[v], s.nodes[v].growth, horizon);
        } else {
            // Cannot save v right now: allow evacuating v's own troops if it falls before anything arrives
            // (keep simple in v1)
        }
    }

    // 2. Score and greedily capture non-owned (or projected-lost) targets.
    while (true) {
        int best_v = -1;
        int best_tau = -1;
        int best_need = 0;
        double best_score = 0.0;
        std::vector<std::pair<int, int>> best_assign;

        for (int v = 0; v < n; ++v) {
            if (tls[v].owner[horizon] == 1) continue;
            // Collect friendly sources sorted by distance to v
            int min_d = 100;
            int max_avail = 0;
            for (int u = 0; u < n; ++u) {
                if (u != v && avail[u] > 0) {
                    min_d = std::min(min_d, s.dist[u][v]);
                    max_avail += avail[u];
                }
            }
            if (min_d > horizon || max_avail <= 0) continue;

            // Consider arrival times: min_d, and also 1 turn after enemy arrival (sniping!)
            std::vector<int> cand_taus;
            cand_taus.push_back(min_d);
            for (int t = min_d; t <= horizon; ++t) {
                if (t > 1 && tls[v].owner[t - 1] == 2 && tls[v].owner[t - 2] != 2) {
                    cand_taus.push_back(t - 1);
                }
                if (tls[v].arr[t][2] > 0 && t + 1 <= horizon && t + 1 >= min_d) {
                    cand_taus.push_back(t + 1);
                }
            }
            std::sort(cand_taus.begin(), cand_taus.end());
            cand_taus.erase(std::unique(cand_taus.begin(), cand_taus.end()), cand_taus.end());

            for (int tau : cand_taus) {
                if (tau > horizon) continue;
                int growth_turns = s.max_turns - (s.turn + tau - 1);
                if (growth_turns <= 0) continue;
                int need = min_troops_to_capture_at(tls[v], s.nodes[v].growth, horizon, tau);
                if (need <= 0 || need > max_avail) continue;

                // Gather sources with dist <= tau
                std::vector<int> srcs;
                int cap = 0;
                for (int u = 0; u < n; ++u) {
                    if (u != v && avail[u] > 0 && s.dist[u][v] <= tau) {
                        srcs.push_back(u);
                        cap += avail[u];
                    }
                }
                if (cap < need) continue;

                // Prefer closest sources
                std::sort(srcs.begin(), srcs.end(), [&](int a, int b) {
                    return s.dist[a][v] < s.dist[b][v];
                });

                // Only launch from sources whose distance is close to tau (avoid huge early waste on neutral)
                int pre_owner = tls[v].owner[tau - 1];
                int g = s.nodes[v].growth;
                double gain = 0.0;
                if (pre_owner == 0) {
                    double net = (double)g * growth_turns - (double)need;
                    if (net <= 0.0) continue;
                    // Early-mid game: growth / (cost + time_cost)
                    double eff_h = std::min((double)growth_turns, 45.0);
                    double val = g * eff_h;
                    gain = val / (need + 4.0 * tau + 1.0);
                    if (rem_turns <= 35) gain = net / (need + 2.0 * tau + 1.0);
                } else {
                    // Capturing enemy node swings 2*g per turn!
                    double eff_h = std::min((double)growth_turns, 45.0);
                    double val = 2.0 * g * eff_h;
                    gain = val / (need + 3.0 * tau + 1.0);
                    if (rem_turns <= 35) gain = (2.0 * g * growth_turns) / (need + 2.0 * tau + 1.0);
                }

                // Prefer sniping slightly after enemy took neutral
                if (gain > best_score) {
                    best_score = gain;
                    best_v = v;
                    best_tau = tau;
                    best_need = need;
                    best_assign.clear();
                    int rem = need;
                    for (int u : srcs) {
                        int take = std::min(rem, avail[u]);
                        best_assign.push_back({u, take});
                        rem -= take;
                        if (rem == 0) break;
                    }
                }
            }
        }

        if (best_v < 0) break;
        for (auto [u, amt] : best_assign) {
            mat[u][best_v] += amt;
            avail[u] -= amt;
            tls[best_v].arr[s.dist[u][best_v]][1] += amt;
        }
        simulate_timeline(tls[best_v], s.nodes[best_v].growth, horizon);
    }

    // 3. Frontline forwarding for surplus troops on interior nodes.
    std::vector<int> en_dist(n, 100);
    for (int i = 0; i < n; ++i) {
        for (int j = 0; j < n; ++j) {
            if (s.nodes[j].owner == 2 || tls[j].owner[horizon] == 2) {
                en_dist[i] = std::min(en_dist[i], s.dist[i][j]);
            }
        }
    }
    for (int u = 0; u < n; ++u) {
        if (s.nodes[u].owner != 1 || avail[u] <= 0) continue;
        // Find owned (or soon-owned) node strictly closer to enemy
        int best_w = -1;
        int best_ed = en_dist[u];
        int best_d = 100;
        for (int w = 0; w < n; ++w) {
            if (w == u) continue;
            if (tls[w].owner[s.dist[u][w]] != 1) continue;
            if (en_dist[w] < best_ed || (en_dist[w] == best_ed && en_dist[w] < en_dist[u] && s.dist[u][w] < best_d)) {
                best_ed = en_dist[w];
                best_d = s.dist[u][w];
                best_w = w;
            }
        }
        if (best_w >= 0 && en_dist[u] > en_dist[best_w]) {
            mat[u][best_w] += avail[u];
            avail[u] = 0;
        }
    }

    return sanitize_orders(s, mat);
}
