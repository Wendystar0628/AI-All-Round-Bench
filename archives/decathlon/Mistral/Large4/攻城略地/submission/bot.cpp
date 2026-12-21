#include "engine.hpp"
#include <vector>
#include <algorithm>
#include <cmath>

// Siege bot: greedy allocator.
//  - Neutral nodes do not grow, so capturing one costs troops+1 (plus in-flight enemies).
//  - Enemy nodes grow while we travel, so they cost troops + growth*dist + 1.
//  - Expand to the best-value affordable target each turn (multi-source funding, no waste).
//  - Keep garrisons against in-flight enemy fleets; pull reinforcements to threatened nodes.
//  - Attack enemy nodes only when our growth exceeds theirs (with slight overkill).
//  - Evacuate nodes that cannot hold.

namespace {

struct Params {
    double distPenalty = 0.2;   // score denominator penalty per unit distance
    double snow = 1.0;          // flat bonus per neutral capture (snowball value)
    double enemyBonus = 4.0;   // extra value for enemy targets
    double holdW = 2.0;         // turns of growth credited when sizing garrisons
    double overkill = 1.3;      // multiplier when attacking enemy nodes
    int maxOrders = 24;
    double growthHorizon = 200.0;
};

std::vector<Order> policy(const State& s, const Params& p) {
    const int n = (int)s.nodes.size();
    std::vector<int> incMe(n, 0), incEnemy(n, 0), maxKEnemy(n, 0);
    for (const auto& f : s.fleets) {
        if (f.owner == 1) incMe[f.to] += f.troops;
        else { incEnemy[f.to] += f.troops; maxKEnemy[f.to] = std::max(maxKEnemy[f.to], f.turns_left); }
    }
    std::vector<int> myNodes, enemyNodes;
    long long myG = 0, opG = 0;
    for (int v = 0; v < n; ++v) {
        if (s.nodes[v].owner == 1) { myNodes.push_back(v); myG += s.nodes[v].growth; }
        else if (s.nodes[v].owner == 2) { enemyNodes.push_back(v); opG += s.nodes[v].growth; }
    }
    std::vector<int> keep(n, 0), avail(n, 0);
    std::vector<char> lost(n, 0);
    for (int v : myNodes) {
        int k = std::min(maxKEnemy[v], 15);
        int threat = incEnemy[v] - incMe[v];
        int hold = (int)(s.nodes[v].growth * (p.holdW + k));
        if (threat > s.nodes[v].troops + hold) lost[v] = 1;
        int need = threat - hold;
        keep[v] = std::min(s.nodes[v].troops, std::max(0, need));
        avail[v] = s.nodes[v].troops - keep[v];
    }
    std::vector<Order> orders;

    auto costOf = [&](int t, int d) -> int {
        int def;
        if (s.nodes[t].owner == 0) def = s.nodes[t].troops + incEnemy[t] - incMe[t];          // neutral: no growth
        else def = s.nodes[t].troops + s.nodes[t].growth * d + incEnemy[t] - incMe[t];          // enemy: grows
        if (def <= 0) return -1; // already covered by in-flight fleets
        return def + 1;
    };
    auto scoreOf = [&](int t, int d, int cost) -> double {
        double remain = p.growthHorizon - s.turn - d + 1;
        if (remain < 1) remain = 1;
        double val = s.nodes[t].growth * remain
                   + (s.nodes[t].owner == 0 ? p.snow : p.enemyBonus * remain / 8.0 + s.nodes[t].troops * 0.2);
        return val / (cost + p.distPenalty * d);
    };

    // 1) Defense: reinforce threatened but survivable nodes from safe neighbours.
    {
        std::vector<int> thr;
        for (int v : myNodes)
            if (!lost[v] && incEnemy[v] - incMe[v] > s.nodes[v].troops + s.nodes[v].growth * std::min(maxKEnemy[v], 15))
                thr.push_back(v);
        std::sort(thr.begin(), thr.end(), [&](int a, int b) {
            return (incEnemy[a] - s.nodes[a].troops) > (incEnemy[b] - s.nodes[b].troops);
        });
        for (int v : thr) {
            int k = std::min(maxKEnemy[v], 15);
            int need = incEnemy[v] - incMe[v] - s.nodes[v].troops - s.nodes[v].growth * k;
            if (need <= 0) continue;
            std::vector<std::pair<int,int>> srcs;
            for (int u : myNodes) if (u != v && !lost[u] && avail[u] > 1) srcs.push_back({s.dist[u][v], u});
            std::sort(srcs.begin(), srcs.end());
            for (auto& pr : srcs) {
                if (need <= 0) break;
                int u = pr.second;
                int send = std::min(need, avail[u]);
                if (send <= 1) continue;
                orders.push_back({u, v, send});
                avail[u] -= send; need -= send;
            }
        }
    }

    // 2) Expansion: repeatedly capture the best-value affordable target (multi-source, no waste).
    {
        std::vector<char> done(n, 0);
        for (int iter = 0; iter < p.maxOrders; ++iter) {
            int bestT = -1; double bestScore = -1; int bestCost = 0;
            for (int t = 0; t < n; ++t) {
                if (done[t] || s.nodes[t].owner == 1) continue;
                if (s.nodes[t].owner == 2 && myG <= opG) { done[t] = 1; continue; } // don't attack enemy unless ahead
                int dmin = 1 << 30;
                for (int v : myNodes) dmin = std::min(dmin, s.dist[v][t]);
                if (dmin >= (1 << 30)) continue;
                int c = costOf(t, dmin);
                if (c < 0) { done[t] = 1; continue; }
                double sc = scoreOf(t, dmin, c);
                if (sc > bestScore) { bestScore = sc; bestT = t; bestCost = c; }
            }
            if (bestT < 0) break;
            int need = bestCost;
            if (s.nodes[bestT].owner == 2) need = (int)(bestCost * p.overkill) + 2;
            std::vector<std::pair<int,int>> srcs;
            for (int v : myNodes) if (avail[v] > 0 && !lost[v]) srcs.push_back({s.dist[v][bestT], v});
            std::sort(srcs.begin(), srcs.end());
            std::vector<Order> part;
            for (auto& pr : srcs) {
                if (need <= 0) break;
                int v = pr.second;
                int take = std::min(need, avail[v]);
                if (take <= 0) continue;
                part.push_back({v, bestT, take});
                need -= take;
            }
            done[bestT] = 1;
            if (need > 0) continue; // not affordable: waste nothing
            for (auto& o : part) { orders.push_back(o); avail[o.from] -= o.troops; }
            if ((int)orders.size() >= p.maxOrders) break;
        }
    }

    // 3) Evacuate nodes that cannot hold: send their troops at the best target or to a friend.
    for (int v : myNodes) {
        if (!lost[v] || avail[v] <= 1) continue;
        int bestT = -1; double bestScore = -1;
        for (int t = 0; t < n; ++t) {
            if (t == v || s.nodes[t].owner == 1) continue;
            int c = costOf(t, s.dist[v][t]);
            if (c < 0 || c > avail[v]) continue;
            double sc = scoreOf(t, s.dist[v][t], c);
            if (sc > bestScore) { bestScore = sc; bestT = t; }
        }
        if (bestT >= 0) { orders.push_back({v, bestT, avail[v]}); avail[v] = 0; }
        else {
            int bestU = -1, bestD = 1 << 30;
            for (int u : myNodes) if (u != v && s.dist[v][u] < bestD) { bestD = s.dist[v][u]; bestU = u; }
            if (bestU >= 0) { orders.push_back({v, bestU, avail[v]}); avail[v] = 0; }
        }
    }
    return orders;
}

} // namespace

std::vector<Order> decide(const State& s) {
    static const Params p;
    return policy(s, p);
}
