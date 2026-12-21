#include "engine.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <limits>
#include <utility>
#include <vector>

namespace {

constexpr int MAXH = 36;

struct Incoming {
    // [offset][owner index 1 or 2]
    std::array<int, 3> sum{};
};

struct SimNode {
    int owner = 0;
    int troops = 0;
    int growth = 0;
};

struct TargetSim {
    std::vector<std::array<int, 3>> ex; // per offset, indexed by owner (1,2)
};

inline void addExisting(TargetSim& ts, const State& s, int node, int H) {
    ts.ex.assign(H + 1, {0, 0, 0});
    for (const auto& f : s.fleets) {
        if (f.to != node) continue;
        int off = f.turns_left - 1;
        if (off < 0) off = 0;
        if (off <= H) ts.ex[off][f.owner] += f.troops;
    }
}

// Simulate a single node with existing fleets and optional new entrant sums.
// extras holds pairs (offset, troops) from owner 1 (our new orders).
inline int simulateTarget(const State& s, int node, int H,
                          const TargetSim& ts,
                          const std::vector<std::pair<int,int>>& extras) {
    SimNode p{s.nodes[node].owner, s.nodes[node].troops, s.nodes[node].growth};
    for (int off = 0; off <= H; ++off) {
        if (p.owner != 0) p.troops += p.growth;
        int sums[3] = {0, 0, 0};
        bool part[3] = {false, false, false};
        // existing arrivals
        for (int o = 1; o <= 2; ++o) {
            if (ts.ex[off][o] > 0) {
                sums[o] += ts.ex[off][o];
                part[o] = true;
            }
        }
        int add1 = 0;
        for (const auto& e : extras) if (e.first == off) add1 += e.second;
        if (add1 > 0) { sums[1] += add1; part[1] = true; }
        // A node's original owner always participates.
        part[p.owner] = true;
        sums[p.owner] += p.troops;
        int owners[3], cnt = 0;
        for (int o = 0; o < 3; ++o) if (part[o]) owners[cnt++] = o;
        bool hasFleetArrival = (ts.ex[off][1] || ts.ex[off][2] || add1);
        if (hasFleetArrival) {
            std::sort(owners, owners + cnt, [&](int a, int b) {
                if (sums[a] != sums[b]) return sums[a] > sums[b];
                return a < b;
            });
            int top = sums[owners[0]];
            int second = (cnt > 1 ? sums[owners[1]] : 0);
            if (cnt > 1 && top == second) {
                p.troops = 0; // owner unchanged
            } else {
                p.owner = owners[0];
                p.troops = top - second;
            }
        }
        if (off == H) return p.owner;
    }
    return p.owner;
}

// Simulate an owned node for survival with total outgoing x launched now.
// extraInbound[off][1] are planned friendly fleets (defense orders).
// extraEnemyAtOff1 is an optional worst-case new attack arriving next turn.
inline bool simulateOwnedSurvive(const State& s, int node, int H,
                                 const TargetSim& ts, int outgoing,
                                 const std::array<std::array<int,3>, MAXH+2>& extraIn,
                                 int extraEnemyAtOff1) {
    int owner = s.nodes[node].owner;
    int troops = s.nodes[node].troops;
    int growth = s.nodes[node].growth;
    for (int off = 0; off <= H; ++off) {
        if (off == 0) troops -= outgoing;
        if (troops < 0) troops = 0;
        if (owner != 0) troops += growth;
        int own = (owner == 1 ? troops : 0);
        int en = (owner == 2 ? troops : 0); // shouldn't happen for owned-node use
        int addOwn = ts.ex[off][1] + extraIn[off][1];
        int addEn = ts.ex[off][2] + extraIn[off][2];
        if (off == 1) addEn += extraEnemyAtOff1;
        if (owner == 1) {
            // Our node always participates; enemy only if arriving.
            if (addEn > 0) {
                int sums0 = 0, sums1 = own + addOwn, sums2 = addEn;
                (void)sums0;
                if (sums1 < sums2) {
                    owner = 2; troops = sums2 - sums1;
                    return false;
                } else if (sums1 == sums2) {
                    troops = 0; // tie, keeps owner 1
                } else {
                    troops = sums1 - sums2;
                }
            } else {
                troops = own + addOwn;
            }
        } else {
            return false;
        }
        if (owner != 1) return false;
    }
    return true;
}

inline int calcMaxOut(const State& s, int node, int H, const TargetSim& ts,
                      const std::array<std::array<int,3>, MAXH+2>& extraIn,
                      int extraEnemyAtOff1) {
    int cur = s.nodes[node].troops;
    if (cur <= 0) return 0;
    if (!simulateOwnedSurvive(s, node, H, ts, 0, extraIn, extraEnemyAtOff1)) return 0;
    if (simulateOwnedSurvive(s, node, H, ts, cur, extraIn, extraEnemyAtOff1)) return cur;
    int lo = 0, hi = cur;
    while (lo + 1 < hi) {
        int mid = (lo + hi) / 2;
        if (simulateOwnedSurvive(s, node, H, ts, mid, extraIn, extraEnemyAtOff1)) lo = mid;
        else hi = mid;
    }
    return lo;
}

// Compute required friendly reinforcements for a node that would lose to known
// enemy fleets, as amounts arriving at each offset (0..H).
inline std::vector<int> defenseNeeds(const State& s, int node, int H, const TargetSim& ts) {
    std::vector<int> need(H + 1, 0);
    int owner = s.nodes[node].owner;
    if (owner != 1) return need;
    int troops = s.nodes[node].troops;
    int growth = s.nodes[node].growth;
    for (int off = 0; off <= H; ++off) {
        if (owner == 1) troops += growth;
        int own = (owner == 1 ? troops : 0);
        int addOwn = ts.ex[off][1];
        int addEn = ts.ex[off][2];
        if (owner == 1) {
            int mine = own + addOwn;
            if (addEn > 0) {
                if (mine >= addEn) {
                    troops = mine - addEn; // tie leaves 0, still owner 1
                } else {
                    int def = addEn - mine;
                    need[off] = def;
                    troops = 0; // hypothetical tie after adding def
                    owner = 1;
                }
            } else {
                troops = mine;
            }
        } else break;
    }
    return need;
}

} // namespace

std::vector<Order> decide(const State& s) {
    const int n = (int)s.nodes.size();
    if (n <= 0) return {};
    if (s.turn >= s.max_turns) return {};
    static int campaignTarget = -1;
    if (campaignTarget < 0 || campaignTarget >= n) campaignTarget = -1;

    // H is the largest arrival offset we simulate (0 means current turn).
    const int remainingTurns = s.max_turns - s.turn + 1;
    const int H = std::max(0, std::min(MAXH - 1, remainingTurns - 1));

    // Existing arrivals per node.
    std::vector<TargetSim> ex(n);
    for (int i = 0; i < n; ++i) addExisting(ex[i], s, i, H);

    // A light "race" model for neutral nodes that are close enough to the
    // opponent that they may plausibly be contested.  It assumes the opponent
    // can send the minimum capture force from its nearest capable node.
    std::vector<TargetSim> tx = ex;
    auto hasEnemyFleetTo = [&](int j) {
        for (const auto& f : s.fleets) if (f.to == j && f.owner == 2) return true;
        return false;
    };
    for (int j = 0; j < n; ++j) {
        if (s.nodes[j].owner != 0) continue;
        if (hasEnemyFleetTo(j)) continue;
        int need = s.nodes[j].troops + 1;
        int de = 1000000;
        for (int k = 0; k < n; ++k) {
            if (s.nodes[k].owner == 2 && s.nodes[k].troops >= need)
                de = std::min(de, s.dist[k][j]);
        }
        if (de == 1000000) continue;
        int dminOwn = 1000000;
        for (int k = 0; k < n; ++k) if (s.nodes[k].owner == 1)
            dminOwn = std::min(dminOwn, s.dist[k][j]);
        if (dminOwn == 1000000) continue;
        // Only model a race when the opponent is roughly as close as we are.
        if (de <= dminOwn + 2) {
            int off = de - 1;
            if (off >= 0 && off <= H) tx[j].ex[off][2] += need;
        }
    }

    // ---------------- Defense against already visible enemy fleets ----------------
    std::array<std::array<int,3>, MAXH+2> emptyIn{};
    std::vector<int> maxSafeReal(n, 0);
    std::vector<char> needsHelp(n, 0);
    for (int i = 0; i < n; ++i) {
        if (s.nodes[i].owner != 1) continue;
        maxSafeReal[i] = calcMaxOut(s, i, H, ex[i], emptyIn, 0);
        if (!simulateOwnedSurvive(s, i, H, ex[i], 0, emptyIn, 0)) needsHelp[i] = 1;
    }

    // Planned friendly defensive arrivals per node and offset.
    std::vector<std::vector<std::array<int,3>>> defIn(n, std::vector<std::array<int,3>>(H + 2, {0,0,0}));

    std::vector<int> defSpent(n, 0);
    std::vector<Order> defenseOrders;
    std::vector<int> avail = maxSafeReal;
    std::vector<char> doomed(n, 0);

    // Process nodes needing help, earliest urgent first.
    for (int pass = 0; pass <= n; ++pass) {
        int best = -1;
        int bestFirst = 1000000;
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner != 1 || !needsHelp[i]) continue;
            auto need = defenseNeeds(s, i, H, ex[i]);
            int first = -1;
            for (int off = 0; off <= H; ++off) if (need[off] > 0) { first = off; break; }
            if (first < 0) { needsHelp[i] = 0; continue; }
            if (first < bestFirst) { bestFirst = first; best = i; }
        }
        if (best < 0) break;
        int target = best;
        auto need = defenseNeeds(s, target, H, ex[target]);
        bool satisfiedAll = true;
        std::vector<int> trialAvail = avail;
        std::vector<Order> trialOrders;
        for (int off = 0; off <= H; ++off) {
            int req = need[off];
            if (req <= 0) continue;
            while (req > 0) {
                int src = -1;
                int srcDist = 1000000;
                for (int j = 0; j < n; ++j) {
                    if (j == target || s.nodes[j].owner != 1 || trialAvail[j] <= 0) continue;
                    int d = s.dist[j][target];
                    if (d - 1 <= off && d < srcDist) {
                        src = j; srcDist = d;
                    }
                }
                if (src < 0) {
                    // try any source with larger availability? none reachable in time
                    satisfiedAll = false;
                    break;
                }
                int amt = std::min(req, trialAvail[src]);
                trialOrders.push_back({src, target, amt});
                trialAvail[src] -= amt;
                req -= amt;
            }
            if (!satisfiedAll) break;
        }
        if (satisfiedAll) {
            avail = trialAvail;
            for (const auto& o : trialOrders) {
                defenseOrders.push_back(o);
                defSpent[o.from] += o.troops;
            }
        } else {
            doomed[target] = 1;
        }
        needsHelp[target] = 0;
    }

    // Rebuild planned inbound from defense orders using stored orders.
    for (const auto& o : defenseOrders) {
        int off = s.dist[o.from][o.to] - 1;
        if (off >= 0 && off <= H + 1) defIn[o.to][off][1] += o.troops;
    }

    // ---------------- Compute offensive budgets ----------------
    std::vector<int> budget(n, 0);
    for (int i = 0; i < n; ++i) {
        if (s.nodes[i].owner != 1) continue;
        if (doomed[i]) {
            budget[i] = s.nodes[i].troops;
            continue;
        }
        // Newly launched attacks become visible next turn; if one is fatal we
        // can still evacuate before its arrival, so do not permanently freeze
        // large garrisons as a hedge against unknown orders.
        int hedgeEnemy = 0;
        std::array<std::array<int,3>, MAXH+2> arr{};
        for (int off = 0; off <= H + 1; ++off) arr[off] = defIn[i][off];
        int mo = calcMaxOut(s, i, H, ex[i], arr, hedgeEnemy);
        int availNow = std::max(0, mo - defSpent[i]);
        budget[i] = availNow;
    }

    // Helpers for target simulation with committed new attack orders.
    std::vector<std::vector<std::pair<int,int>>> committed(n); // node -> (offset, troops) from us
    std::vector<std::array<int,3>> extraDummy;
    // Choose targets greedily by ROI.
    std::vector<char> resolved(n, 0);
    std::vector<int> orderFrom, orderTo, orderAmt;
    auto projectedOwner = [&](int j) {
        return simulateTarget(s, j, H, tx[j], committed[j]);
    };
    auto hasFriendlyInbound = [&](int j) {
        for (const auto& f : s.fleets) if (f.to == j && f.owner == 1) return true;
        return false;
    };

    auto targetScore = [&](int j) -> double {
        if (s.nodes[j].owner == 1) return -1e100;
        // if existing/committed attack already leaves it ours by horizon, skip allocating.
        int dmin = 1000000;
        int dminAll = 1000000;
        int anyBudget = 0;
        for (int i = 0; i < n; ++i) if (s.nodes[i].owner == 1) {
            dminAll = std::min(dminAll, s.dist[i][j]);
            if (budget[i] > 0) {
                dmin = std::min(dmin, s.dist[i][j]);
                anyBudget += budget[i];
            }
        }
        if (dmin == 1000000 || dminAll == 1000000) return -1e100;
        dmin = dminAll;
        int remaining = s.max_turns - s.turn + 1;
        // Estimate effective cost ignoring existing friendly incoming (handled by sim).
        double baseCost = s.nodes[j].troops + 1.0;
        if (s.nodes[j].owner == 2) baseCost += s.nodes[j].growth * std::max(0, dmin - 1);
        if (s.nodes[j].owner == 0) {
            int de = 1000000;
            for (int k = 0; k < n; ++k) if (s.nodes[k].owner == 2)
                de = std::min(de, s.dist[k][j]);
            if (de < dmin) baseCost += 0.7 * s.nodes[j].growth * (dmin - de);
            if (de <= dmin) baseCost *= 1.15; // contested, slightly worse odds
        }
        // include visible inbound hostile/friendly roughly
        int hostileIn = 0, friendlyIn = 0;
        for (const auto& f : s.fleets) if (f.to == j) {
            if (f.owner == 2) hostileIn += f.troops;
            else friendlyIn += f.troops;
        }
        double cost = std::max(1.0, baseCost + hostileIn - friendlyIn);
        double g = s.nodes[j].growth;
        double turns = std::max(1, remaining - dmin + 1);
        double value = g * turns;
        if (s.nodes[j].owner == 2) value *= 1.7; // denying enemy growth too
        double distPenalty = 0.12 * dmin;
        double score = (value - cost) / (cost + 1.5 * distPenalty + 1.0);
        if (s.nodes[j].owner == 2) score *= 0.72; // attacking players is riskier
        if (s.nodes[j].owner == 0) {
            int de = 1000000;
            for (int k = 0; k < n; ++k) if (s.nodes[k].owner == 2)
                de = std::min(de, s.dist[k][j]);
            if (de < dmin + 4) return -1e100;   // clear speed advantage only
        }
        return score;
    };

    auto tryCapture = [&](int j, bool commit) -> bool {
        if (s.nodes[j].owner == 1) return false;
        // If it is already going to become ours, treat as resolved.
        if (simulateTarget(s, j, H, tx[j], committed[j]) == 1) return true;
        std::vector<int> localBud = budget;
        std::vector<std::pair<int,int>> extras = committed[j];
        struct Src { int i, off, bud; };
        std::vector<Src> srcs;
        for (int i = 0; i < n; ++i) if (s.nodes[i].owner == 1 && localBud[i] > 0) {
            int off = s.dist[i][j] - 1;
            if (off >= 1 && off <= H) srcs.push_back({i, off, localBud[i]});
        }
        std::sort(srcs.begin(), srcs.end(), [&](const Src&a, const Src&b) {
            if (a.off != b.off) return a.off < b.off;
            if (a.bud != b.bud) return a.bud > b.bud;
            return a.i < b.i;
        });
        std::vector<Order> newOrders;
        for (auto& sc : srcs) {
            if (simulateTarget(s, j, H, tx[j], extras) == 1) break;
            int off = sc.off;
            // first test zero / already
            int curBud = localBud[sc.i];
            if (curBud <= 0) continue;
            extras.push_back({off, curBud});
            bool canWithAll = (simulateTarget(s, j, H, tx[j], extras) == 1);
            extras.pop_back();
            int take = 0;
            if (canWithAll) {
                int lo = 0, hi = curBud;
                // find minimal positive x that yields owner 1
                while (lo + 1 < hi) {
                    int mid = (lo + hi) / 2;
                    extras.push_back({off, mid});
                    bool ok = (simulateTarget(s, j, H, tx[j], extras) == 1);
                    extras.pop_back();
                    if (ok) hi = mid; else lo = mid;
                }
                take = hi;
                extras.push_back({off, take});
                localBud[sc.i] -= take;
                newOrders.push_back({sc.i, j, take});
            } else {
                take = curBud;
                extras.push_back({off, take});
                localBud[sc.i] -= take;
                newOrders.push_back({sc.i, j, take});
            }
        }
        bool success = (simulateTarget(s, j, H, tx[j], extras) == 1);
        if (success && commit) {
            budget = localBud;
            committed[j] = extras;
            for (auto& o : newOrders) {
                orderFrom.push_back(o.from);
                orderTo.push_back(o.to);
                orderAmt.push_back(o.troops);
            }
        }
        return success;
    };

    // First resolve any targets already guaranteed by existing fleets/orders.
    for (int j = 0; j < n; ++j) {
        if (s.nodes[j].owner != 1 && simulateTarget(s, j, H, tx[j], committed[j]) == 1) {
            resolved[j] = 1;
        }
    }

    bool anyNeutralLeft = false;
    for (int j = 0; j < n; ++j) if (s.nodes[j].owner == 0) anyNeutralLeft = true;
    bool anySafeOwned = false;
    for (int i = 0; i < n; ++i)
        if (s.nodes[i].owner == 1 && !doomed[i]) anySafeOwned = true;
    std::vector<int> hubs;
    if (anyNeutralLeft) {
        std::vector<int> refs;
        for (int j = 0; j < n; ++j) if (s.nodes[j].owner != 1) refs.push_back(j);
        if (!refs.empty()) {
            std::vector<int> fd(n, 1000000);
            int minFd = 1000000;
            for (int i = 0; i < n; ++i) {
                if (s.nodes[i].owner != 1) continue;
                if (anySafeOwned && doomed[i]) continue;
                for (int j : refs) fd[i] = std::min(fd[i], s.dist[i][j]);
                minFd = std::min(minFd, fd[i]);
            }
            std::vector<int> cand;
            for (int i = 0; i < n; ++i) {
                if (s.nodes[i].owner != 1 || fd[i] == 1000000) continue;
                if (fd[i] <= minFd + 2) cand.push_back(i);
            }
            std::sort(cand.begin(), cand.end(), [&](int a, int b) {
                if (fd[a] != fd[b]) return fd[a] < fd[b];
                if (s.nodes[a].growth != s.nodes[b].growth)
                    return s.nodes[a].growth > s.nodes[b].growth;
                return a < b;
            });
            for (int c : cand) {
                bool close = false;
                for (int h : hubs) if (s.dist[c][h] <= 4) { close = true; break; }
                if (!close) hubs.push_back(c);
            }
        }
    }
    if (hubs.empty()) {
        int best = -1;
        long long bestSum = std::numeric_limits<long long>::max();
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner != 1) continue;
            if (anySafeOwned && doomed[i]) continue;
            long long sum = 0;
            for (int j = 0; j < n; ++j) sum += s.dist[i][j];
            if (sum < bestSum || (sum == bestSum && i > best)) { bestSum = sum; best = i; }
        }
        if (best >= 0) hubs.push_back(best);
    }
    if (!hubs.empty()) {
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner != 1 || budget[i] <= 0) continue;
            int h = hubs[0], bestD = s.dist[i][hubs[0]];
            for (int x : hubs) {
                int d = s.dist[i][x];
                if (d < bestD || (d == bestD && s.nodes[x].troops > s.nodes[h].troops)) {
                    bestD = d; h = x;
                }
            }
            if (h == i) continue;
            int off = s.dist[i][h] - 1;
            if (off < 1 || off > H) continue;
            int amt = budget[i];
            budget[i] = 0;
            orderFrom.push_back(i); orderTo.push_back(h); orderAmt.push_back(amt);
        }
        int enemyMaxNode = 0, enemySum = 0;
        for (int j = 0; j < n; ++j) if (s.nodes[j].owner == 2) {
            if (j == 1) continue;
            enemyMaxNode = std::max(enemyMaxNode, s.nodes[j].troops);
            enemySum += s.nodes[j].troops;
        }
        int hubReserve = anyNeutralLeft ? 0
            : enemyMaxNode / 2 + (enemySum - enemyMaxNode) / 5;
        std::sort(hubs.begin(), hubs.end(), [&](int a, int b) {
            return budget[a] > budget[b];
        });
        std::vector<char> triedGlobal(n, 0);
        for (int hub : hubs) {
            if (budget[hub] <= 0) continue;
            std::vector<char> tried = triedGlobal;
            for (int iter = 0; iter < n; ++iter) {
                bool haveNeutral = false;
                for (int j = 0; j < n; ++j) {
                    if (s.nodes[j].owner != 0) continue;
                    int po = projectedOwner(j);
                    if (po == 1) continue;
                    if (po == 2 && !hasFriendlyInbound(j)) continue;
                    if (targetScore(j) > 1e-9) { haveNeutral = true; break; }
                }
                int bestJ = -1;
                double bestScore = 1e-9;
                for (int j = 0; j < n; ++j) {
                    if (tried[j] || j == hub || s.nodes[j].owner == 1) continue;
                    bool closerHub = false;
                    for (int x : hubs) if (x != hub && budget[x] > 0 &&
                        s.dist[x][j] < s.dist[hub][j]) { closerHub = true; break; }
                    if (closerHub) continue;
                    if (s.nodes[j].owner == 0) {
                        int po = projectedOwner(j);
                        if (po == 2 && !hasFriendlyInbound(j)) continue;
                    }
                    if (projectedOwner(j) == 1) continue;
                    if (haveNeutral && s.nodes[j].owner != 0) continue;
                    double sc = targetScore(j);
                    if (sc > bestScore) { bestScore = sc; bestJ = j; }
                }
                if (bestJ < 0) break;
                tried[bestJ] = 1;
                int off = s.dist[hub][bestJ] - 1;
                if (off < 1 || off > H) continue;
                int curBud = std::max(0, budget[hub] - hubReserve);
                if (curBud <= 0) break;
                std::vector<std::pair<int,int>> extras = committed[bestJ];
                extras.push_back({off, curBud});
                bool can = (simulateTarget(s, bestJ, H, tx[bestJ], extras) == 1);
                extras.pop_back();
                if (!can) continue;
                int lo = 0, hi = curBud;
                while (lo + 1 < hi) {
                    int mid = (lo + hi) / 2;
                    extras.push_back({off, mid});
                    bool ok = (simulateTarget(s, bestJ, H, tx[bestJ], extras) == 1);
                    extras.pop_back();
                    if (ok) hi = mid; else lo = mid;
                }
                int take = hi;
                budget[hub] -= take;
                committed[bestJ].push_back({off, take});
                orderFrom.push_back(hub); orderTo.push_back(bestJ); orderAmt.push_back(take);
                triedGlobal[bestJ] = 1;
            }
        }
    }

    // Add defense orders first.
    for (const auto& o : defenseOrders) {
        if (o.troops > 0) { orderFrom.push_back(o.from); orderTo.push_back(o.to); orderAmt.push_back(o.troops); }
    }

    // Aggregate by (from,to) while respecting source troop availability.
    std::vector<Order> out;
    // We'll use a small map array; orders count is tiny.
    struct Key { int f, t; };
    std::vector<Key> keys;
    std::vector<int> vals;
    for (size_t k = 0; k < orderFrom.size(); ++k) {
        int f = orderFrom[k], t = orderTo[k], a = orderAmt[k];
        if (a <= 0 || f < 0 || f >= n || t < 0 || t >= n || f == t) continue;
        int idx = -1;
        for (size_t q = 0; q < keys.size(); ++q) if (keys[q].f == f && keys[q].t == t) { idx = (int)q; break; }
        if (idx < 0) { keys.push_back({f, t}); vals.push_back(a); }
        else vals[idx] += a;
    }
    // Deduplicate already did. Now order commands per source; make sure we do not exceed troops.
    std::vector<int> remain(n);
    for (int i = 0; i < n; ++i) remain[i] = (s.nodes[i].owner == 1 ? s.nodes[i].troops : 0);
    for (size_t q = 0; q < keys.size(); ++q) {
        int f = keys[q].f, t = keys[q].t;
        int a = std::min(vals[q], remain[f]);
        if (a <= 0) continue;
        remain[f] -= a;
        out.push_back({f, t, a});
        if ((int)out.size() >= 1000) break;
    }
    return out;
}
