#include "engine.hpp"
#include <vector>
#include <array>
#include <algorithm>
#include <chrono>
#include <cmath>

#ifndef P_EXPAND_MARGIN
#define P_EXPAND_MARGIN 0.0
#endif
#ifndef P_ATTACK_MARGIN
#define P_ATTACK_MARGIN 5.0
#endif
#ifndef P_DEFEND_SLACK
#define P_DEFEND_SLACK 2.0
#endif
#ifndef P_GROWTH_W
#define P_GROWTH_W 1.0
#endif
#ifndef P_ENEMY_BONUS
#define P_ENEMY_BONUS 30.0
#endif
#ifndef P_ENEMY_GM
#define P_ENEMY_GM 2.0
#endif
#ifndef P_RESERVE_FRAC
#define P_RESERVE_FRAC 0.0
#endif
#ifndef P_TIME_W
#define P_TIME_W 0.0
#endif
#ifndef P_DEFEND_EARLY
#define P_DEFEND_EARLY 0
#endif
#ifndef P_HORIZON
#define P_HORIZON 21
#endif
#ifndef P_MODE
#define P_MODE 0
#endif
#ifndef P_CONTEST_VALUE
#define P_CONTEST_VALUE 1
#endif
#ifndef P_HOLD_DISCOUNT
#define P_HOLD_DISCOUNT 1
#endif
#ifndef P_DEFENDER_DISCOUNT
#define P_DEFENDER_DISCOUNT 1.0
#endif
#ifndef P_STAGE
#define P_STAGE 1
#endif
#ifndef P_STAGE_FRAC
#define P_STAGE_FRAC 1.0
#endif
#ifndef P_STAGE_START_TURN
#define P_STAGE_START_TURN 20
#endif
#ifndef P_EVAC
#define P_EVAC 1
#endif
#ifndef P_RACE_PROB
#define P_RACE_PROB 0.6
#endif
#ifndef P_DEFENSE_SORT
#define P_DEFENSE_SORT 1
#endif
#ifndef P_ITERS
#define P_ITERS 3
#endif
#ifndef P_COUNTER_BONUS
#define P_COUNTER_BONUS 0.0
#endif
#ifndef P_COUNTER_THRESH
#define P_COUNTER_THRESH 60
#endif
#ifndef P_W_TROOP
#define P_W_TROOP 1.0
#endif
#ifndef P_W_GROWTH
#define P_W_GROWTH 0.6
#endif
#ifndef P_W_NODE
#define P_W_NODE 1.0
#endif
#ifndef P_BUDGET
#define P_BUDGET 34.0
#endif
#ifndef P_ROLLOUT_H
#define P_ROLLOUT_H 10
#endif

namespace {

using Clock = std::chrono::steady_clock;
const Clock::time_point g_t0 = Clock::now();
inline double elapsedMs() {
    return std::chrono::duration<double, std::milli>(Clock::now() - g_t0).count();
}

struct Params {
    double expandMargin = P_EXPAND_MARGIN;
    double attackMargin = P_ATTACK_MARGIN;
    double defendSlack = P_DEFEND_SLACK;
    double growthW = P_GROWTH_W;
    double troopW = 1.0;
    double enemyBonus = P_ENEMY_BONUS;
    double enemyGrowthMult = P_ENEMY_GM;
    double reserveFrac = P_RESERVE_FRAC;
    double timeW = P_TIME_W;
    int horizon = P_HORIZON;
    bool defendEarly = (P_DEFEND_EARLY != 0);
    bool contestValue = (P_CONTEST_VALUE != 0);
    bool holdDiscount = (P_HOLD_DISCOUNT != 0);
    double defenderDiscount = P_DEFENDER_DISCOUNT;
    int stage = P_STAGE;
    double stageFrac = P_STAGE_FRAC;
    int stageStartTurn = P_STAGE_START_TURN;
    int evac = P_EVAC;
    double raceProb = P_RACE_PROB;
    int defenseSort = P_DEFENSE_SORT;
    int iters = P_ITERS;
    double counterBonus = P_COUNTER_BONUS;
    int counterThresh = P_COUNTER_THRESH;
    double wTroop = P_W_TROOP;
    double wGrowth = P_W_GROWTH;
    double wNode = P_W_NODE;
};

struct Proj {
    int n = 0, H = 0;
    std::vector<std::vector<int>> ownerBefore, garrBefore;
    std::vector<std::vector<std::array<int,3>>> fleetSum;
};

Proj project(const State& s, int H,
             const std::vector<Order>* myPlans,
             const std::vector<Order>* oppPlans) {
    Proj P;
    const int n = (int)s.nodes.size();
    P.n = n; P.H = H;
    P.ownerBefore.assign(n, std::vector<int>(H, 0));
    P.garrBefore.assign(n, std::vector<int>(H, 0));
    P.fleetSum.assign(n, std::vector<std::array<int,3>>(H, {0,0,0}));
    struct AF { int k, owner, troops; };
    std::vector<std::vector<AF>> arr(n);
    for (const auto& f : s.fleets) {
        int k = f.turns_left - 1;
        if (k < 0) k = 0;
        if (k < H && f.to >= 0 && f.to < n) arr[f.to].push_back({k, f.owner, f.troops});
    }
    std::vector<int> departed(n, 0);
    auto applyPlans = [&](const std::vector<Order>* plans, int owner) {
        if (!plans) return;
        std::vector<int> avail(n, 0);
        for (int i = 0; i < n; ++i) avail[i] = s.nodes[i].troops;
        for (const auto& o : *plans) {
            if (o.from < 0 || o.from >= n || o.to < 0 || o.to >= n) continue;
            if (s.nodes[o.from].owner != owner) continue;
            if (o.from == o.to || o.troops <= 0) continue;
            int tr = std::min(o.troops, avail[o.from]);
            if (tr <= 0) continue;
            avail[o.from] -= tr;
            departed[o.from] += tr;
            int k = s.dist[o.from][o.to] - 1;
            if (k >= 0 && k < H) arr[o.to].push_back({k, owner, tr});
        }
    };
    applyPlans(myPlans, 1);
    applyPlans(oppPlans, 2);
    for (int i = 0; i < n; ++i) {
        int owner = s.nodes[i].owner;
        int troops = s.nodes[i].troops - departed[i];
        if (troops < 0) troops = 0;
        const int growth = s.nodes[i].growth;
        auto& list = arr[i];
        std::sort(list.begin(), list.end(), [](const AF& a, const AF& b) { return a.k < b.k; });
        size_t idx = 0;
        for (int k = 0; k < H; ++k) {
            if (owner != 0) troops += growth;
            P.ownerBefore[i][k] = owner;
            P.garrBefore[i][k] = troops;
            std::array<int,3> fs{0,0,0};
            bool any = false;
            while (idx < list.size() && list[idx].k == k) {
                fs[list[idx].owner] += list[idx].troops;
                any = true; ++idx;
            }
            P.fleetSum[i][k] = fs;
            if (!any) continue;
            std::array<int,3> sums{0,0,0};
            std::array<bool,3> part{false,false,false};
            sums[owner] += troops; part[owner] = true;
            for (int o = 0; o < 3; ++o) if (fs[o] > 0) { sums[o] += fs[o]; part[o] = true; }
            int os[3], cnt = 0;
            for (int o = 0; o < 3; ++o) if (part[o]) os[cnt++] = o;
            std::sort(os, os + cnt, [&](int a, int b) {
                return sums[a] != sums[b] ? sums[a] > sums[b] : a < b;
            });
            int top = sums[os[0]];
            int sec = cnt > 1 ? sums[os[1]] : 0;
            bool tie = cnt > 1 && top == sec;
            if (!tie) owner = os[0];
            troops = tie ? 0 : top - sec;
        }
    }
    return P;
}

int minDistToOwner(const State& s, int i, int owner) {
    int best = 1000;
    for (int j = 0; j < (int)s.nodes.size(); ++j)
        if (s.nodes[j].owner == owner) best = std::min(best, s.dist[i][j]);
    return best;
}

struct Ctx {
    const State& s;
    const Params& pa;
    int n, H, remaining, myNodeCount = 0;
    std::vector<int> sendable;
    std::vector<char> isMine, frozen;
    std::vector<Order> orders;
    std::vector<int> drained; // max enemy fleet troops departed from each node
    Ctx(const State& st, const Params& p) : s(st), pa(p) {
        n = (int)s.nodes.size();
        H = pa.horizon;
        remaining = s.max_turns - s.turn + 1;
        sendable.assign(n, 0);
        isMine.assign(n, 0);
        frozen.assign(n, 0);
        drained.assign(n, 0);
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner == 1) {
                isMine[i] = 1; ++myNodeCount;
                sendable[i] = (int)(s.nodes[i].troops * (1.0 - pa.reserveFrac));
            }
        }
        for (const auto& f : s.fleets)
            if (f.owner == 2 && f.from >= 0 && f.from < n)
                drained[f.from] = std::max(drained[f.from], f.troops);
    }
};

// one offense pass: generate candidates from projection P, fund greedily
void offensePass(Ctx& c, const Proj& P) {
    const State& s = c.s;
    const Params& pa = c.pa;
    const int n = c.n, H = c.H, remaining = c.remaining;
    struct Cand { double val; int tgt, k, cost; std::vector<int> sources; };
    std::vector<Cand> cands;
    for (int tgt = 0; tgt < n; ++tgt) {
        if (c.isMine[tgt]) continue;
        for (int k = 0; k < H && k < remaining; ++k) {
            const int oK = P.ownerBefore[tgt][k];
            int myExist = P.fleetSum[tgt][k][1] + (oK == 1 ? P.garrBefore[tgt][k] : 0);
            int otherMax = 0;
            for (int o = 0; o < 3; ++o) {
                if (o == 1) continue;
                int sum = P.fleetSum[tgt][k][o] + (oK == o ? P.garrBefore[tgt][k] : 0);
                if (sum > otherMax) otherMax = sum;
            }
            // race check for neutral targets
            if (pa.raceProb > 0 && s.nodes[tgt].owner == 0 && c.drained[tgt] == 0) {
                int kEn = 1000;
                for (int e = 0; e < n; ++e)
                    if (s.nodes[e].owner == 2) kEn = std::min(kEn, s.dist[e][tgt] - 1);
                const int g0 = s.nodes[tgt].growth;
                if (kEn < k) otherMax += (int)(pa.raceProb * (1.0 + g0 * (double)(k - kEn)));
                else if (kEn == k) otherMax += (int)(pa.raceProb * (P.garrBefore[tgt][k] + 1));
            }
            const int req = otherMax - myExist + 1;
            if (req <= 0) continue;
            const int ownerAtArrival = pa.contestValue ? oK : s.nodes[tgt].owner;
            if (ownerAtArrival == 1) continue;
            const double margin = (ownerAtArrival == 0) ? pa.expandMargin : pa.attackMargin;
            const int cost = req + (int)margin;
            std::vector<int> srcs;
            int avail = 0;
            for (int m = 0; m < n; ++m) {
                if (!c.isMine[m] || c.sendable[m] <= 0) continue;
                if (s.dist[m][tgt] - 1 != k) continue;
                srcs.push_back(m);
                avail += c.sendable[m];
            }
            if (avail < cost || srcs.empty()) continue;
            const int g = s.nodes[tgt].growth;
            double holdTurns = std::max(0, remaining - k);
            if (pa.holdDiscount) {
                int garr = myExist + cost - otherMax;
                if (garr < 0) garr = 0;
                for (int k2 = k + 1; k2 < H && k2 < remaining; ++k2) {
                    garr += g + P.fleetSum[tgt][k2][1];
                    int threat = P.fleetSum[tgt][k2][2];
                    if (threat > garr) { holdTurns = k2 - k; break; }
                    garr -= threat;
                }
            }
            const double transit = cost * pa.troopW * (1.0 + pa.timeW * k);
            double val;
            if (ownerAtArrival == 0) {
                val = g * holdTurns * pa.growthW - transit;
            } else {
                double attackVal = pa.enemyGrowthMult * g * holdTurns * pa.growthW + pa.enemyBonus;
                bool prepared = pa.contestValue && oK == 2 && s.nodes[tgt].owner != 2;
                if (prepared) attackVal *= pa.defenderDiscount;
                if (c.drained[tgt] >= pa.counterThresh) attackVal += pa.counterBonus;
                val = attackVal - transit;
            }
            if (val <= 0) continue;
            cands.push_back({val, tgt, k, cost, std::move(srcs)});
        }
    }
    std::sort(cands.begin(), cands.end(), [](const Cand& a, const Cand& b) { return a.val > b.val; });
    for (auto& cd : cands) {
        int avail = 0;
        for (int m : cd.sources) avail += c.sendable[m];
        if (avail < cd.cost) continue;
        std::sort(cd.sources.begin(), cd.sources.end(), [&](int a, int b) { return c.sendable[a] > c.sendable[b]; });
        int left = cd.cost;
        for (int m : cd.sources) {
            if (left <= 0) break;
            int take = std::min(c.sendable[m], left);
            if (take <= 0) continue;
            c.orders.push_back({m, cd.tgt, take});
            c.sendable[m] -= take;
            left -= take;
        }
    }
}

std::vector<Order> policyWithProj(const State& s, const Params& pa, const std::vector<Order>* oppPlans) {
    Ctx c(s, pa);
    const int n = c.n, H = c.H, t = s.turn, remaining = c.remaining;
    if (c.myNodeCount == 0) return c.orders;

    Proj P0 = project(s, H, nullptr, oppPlans);

    // ---- defense needs (from initial projection) ----
    std::vector<int> defendK(n, -1), defendD(n, 0);
    for (int i = 0; i < n; ++i) {
        if (!c.isMine[i]) continue;
        for (int k = 0; k < H; ++k) {
            if (P0.ownerBefore[i][k] != 1) break;
            int enemySum = P0.fleetSum[i][k][2];
            int mySum = P0.fleetSum[i][k][1] + P0.garrBefore[i][k];
            if (enemySum > mySum) { defendK[i] = k; defendD[i] = enemySum - mySum; break; }
        }
    }
    for (int i = 0; i < n; ++i)
        if (defendK[i] >= 0) { c.frozen[i] = 1; c.sendable[i] = 0; }

    // ---- defense funding (all-or-nothing, multi-source) ----
    {
        std::vector<int> idx(n);
        for (int i = 0; i < n; ++i) idx[i] = i;
        std::sort(idx.begin(), idx.end(), [&](int a, int b) {
            if (pa.defenseSort == 1) {
                long long va = (long long)s.nodes[a].growth * remaining;
                long long vb = (long long)s.nodes[b].growth * remaining;
                bool da = defendK[a] >= 0, db = defendK[b] >= 0;
                if (da != db) return da > db;
                if (va != vb) return va > vb;
                return a < b;
            }
            int ka = defendK[a] < 0 ? 1000 : defendK[a];
            int kb = defendK[b] < 0 ? 1000 : defendK[b];
            return ka != kb ? ka < kb : a < b;
        });
        for (int i : idx) {
            if (defendK[i] < 0) continue;
            const int kstar = defendK[i];
            const int need = defendD[i] + (int)pa.defendSlack;
            std::vector<int> srcs;
            for (int m = 0; m < n; ++m) {
                if (!c.isMine[m] || m == i || c.sendable[m] <= 0) continue;
                if (defendK[m] >= 0) continue;
                if (s.dist[m][i] - 1 > kstar) continue;
                srcs.push_back(m);
            }
            std::sort(srcs.begin(), srcs.end(), [&](int a, int b) {
                int aa = s.dist[a][i], ab = s.dist[b][i];
                if (aa != ab) return pa.defendEarly ? aa < ab : aa > ab;
                return c.sendable[a] > c.sendable[b];
            });
            int avail = 0;
            for (int m : srcs) avail += c.sendable[m];
            if (avail < need) continue; // doomed
            int left = need;
            for (int m : srcs) {
                if (left <= 0) break;
                int take = std::min(c.sendable[m], left);
                c.orders.push_back({m, i, take});
                c.sendable[m] -= take;
                left -= take;
            }
            defendK[i] = -1; // saved
        }
    }

    // ---- evacuation of nodes falling this very settlement ----
    if (pa.evac == 1) {
        for (int i = 0; i < n; ++i) {
            if (!c.isMine[i] || defendK[i] != 0) continue;
            if (c.myNodeCount > 1) continue; // only last node
            int G = s.nodes[i].troops;
            if (G <= 0) continue;
            int dest = -1; double bestScore = -1e18;
            for (int j = 0; j < n; ++j) {
                if (j == i) continue;
                double sc;
                if (s.nodes[j].owner == 1) {
                    int threat = 0;
                    for (int k = 0; k < H; ++k) threat += P0.fleetSum[j][k][2];
                    sc = 1000.0 - threat * 10.0 - minDistToOwner(s, j, 2);
                } else if (s.nodes[j].owner == 0) {
                    int k = s.dist[i][j] - 1;
                    if (k >= H) continue;
                    int oK = P0.ownerBefore[j][k];
                    int need = P0.fleetSum[j][k][2] + (oK == 2 ? P0.garrBefore[j][k] : 0)
                             + (oK == 0 ? P0.garrBefore[j][k] : 0) + 1;
                    if (G < need) continue;
                    sc = 500.0 + s.nodes[j].growth * 10.0 - need;
                } else {
                    int k = s.dist[i][j] - 1;
                    if (k >= H) continue;
                    int oK = P0.ownerBefore[j][k];
                    int need = P0.fleetSum[j][k][1] + (oK == 1 ? P0.garrBefore[j][k] : 0)
                             + P0.fleetSum[j][k][2] + (oK == 2 ? P0.garrBefore[j][k] : 0) + 1;
                    if (G < need) continue;
                    sc = 100.0 + s.nodes[j].growth * 5.0 - need;
                }
                if (sc > bestScore) { bestScore = sc; dest = j; }
            }
            if (dest >= 0) {
                c.orders.push_back({i, dest, G});
                c.sendable[i] = 0;
                defendK[i] = -1;
            }
        }
    }

    // ---- doomed nodes: counterattack mode unfreezes them ----
    if (pa.evac == 2) {
        for (int i = 0; i < n; ++i) {
            if (!c.isMine[i] || defendK[i] < 0) continue;
            c.frozen[i] = 0;
            c.sendable[i] = s.nodes[i].troops;
        }
    }

    // ---- offense: iterative waves with re-projection ----
    for (int iter = 0; iter < pa.iters; ++iter) {
        Proj P = (iter == 0) ? P0 : project(s, H, &c.orders, oppPlans);
        size_t before = c.orders.size();
        offensePass(c, P);
        if (c.orders.size() == before) break;
    }

    // ---- staging: flow surplus from rear nodes to the best forward platform ----
    if (pa.stage > 0 && t >= pa.stageStartTurn && remaining > 30) {
        std::vector<int> dEnemy(n, 1000);
        for (int i = 0; i < n; ++i) dEnemy[i] = minDistToOwner(s, i, 2);
        int bestDest = -1; double bestScore = -1e18;
        for (int j = 0; j < n; ++j) {
            if (!c.isMine[j] || c.frozen[j] || defendK[j] >= 0) continue;
            double sc = 0.0;
            for (int e = 0; e < n; ++e)
                if (s.nodes[e].owner == 2) sc += 1.0 / (1.0 + s.dist[j][e]);
            sc += 0.3 * s.nodes[j].growth;
            if (sc > bestScore) { bestScore = sc; bestDest = j; }
        }
        if (bestDest >= 0) {
            for (int m = 0; m < n; ++m) {
                if (!c.isMine[m] || m == bestDest || c.frozen[m] || c.sendable[m] <= 0) continue;
                if (dEnemy[m] <= dEnemy[bestDest]) continue;
                int amount = (int)(c.sendable[m] * pa.stageFrac);
                if (amount <= 0) continue;
                c.orders.push_back({m, bestDest, amount});
                c.sendable[m] -= amount;
            }
        }
    }
    return c.orders;
}

std::vector<Order> policy(const State& s, const Params& pa, const Params& oppPa, int depth) {
    if (depth <= 0) {
        return policyWithProj(s, pa, nullptr);
    }
    State sf = flip(s);
    std::vector<Order> oppOrders = policy(sf, oppPa, oppPa, depth - 1);
    return policyWithProj(s, pa, &oppOrders);
}

double evalState(const State& s, const Params& pa) {
    int r = result(s);
    if (r == 1) return 1e7;
    if (r == 2) return -1e7;
    if (r == 3) return 0.0;
    double myT = 0, opT = 0, myG = 0, opG = 0;
    int myN = 0, opN = 0;
    for (const auto& p : s.nodes) {
        if (p.owner == 1) { myT += p.troops; myG += p.growth; ++myN; }
        else if (p.owner == 2) { opT += p.troops; opG += p.growth; ++opN; }
    }
    for (const auto& f : s.fleets) {
        if (f.owner == 1) myT += f.troops;
        else if (f.owner == 2) opT += f.troops;
    }
    const int remaining = s.max_turns - s.turn + 1;
    return (myT - opT) * pa.wTroop
         + (myG - opG) * remaining * pa.wGrowth
         + (myN - opN) * pa.wNode;
}

double rolloutEval(State s, const Params& paRoll, int H) {
    double accum = 0.0, discount = 1.0;
    for (int h = 0; h <= H; ++h) {
        int r = result(s);
        if (r == 1) return 1e7 + accum;
        if (r == 2) return -1e7 + accum;
        if (r == 3) return accum;
        accum += evalState(s, paRoll) * discount;
        discount *= 0.85;
        if (h == H) break;
        std::vector<Order> myO = policy(s, paRoll, paRoll, 0);
        State sf = flip(s);
        std::vector<Order> opO = policy(sf, paRoll, paRoll, 0);
        s = step(s, myO, opO);
    }
    return accum;
}

std::vector<Params> makeVariations(const Params& base) {
    std::vector<Params> v;
    Params p;
    p = base; p.growthW = 0.4; v.push_back(p);
    p = base; p.growthW = 2.5; v.push_back(p);
    p = base; p.reserveFrac = 0.15; v.push_back(p);
    p = base; p.enemyBonus = 150.0; v.push_back(p);
    p = base; p.stage = 0; v.push_back(p);
    p = base; p.raceProb = 0.0; v.push_back(p);
    p = base; p.defendSlack = 20.0; v.push_back(p);
    p = base; p.counterBonus = 100.0; v.push_back(p);
    return v;
}

} // namespace

std::vector<Order> decide(const State& s) {
#if P_MODE == 0
    Params base;
    return policy(s, base, base, 0);
#elif P_MODE == 1
    Params base;
    return policy(s, base, base, 1);
#else
    const bool firstTurn = (s.turn == 1);
    const double budget = firstTurn ? 800.0 : (double)P_BUDGET;
    const int H = firstTurn ? 30 : (int)P_ROLLOUT_H;
    Params base;
    State sf = flip(s);
    std::vector<std::vector<Order>> oppModels;
    oppModels.push_back(policy(sf, base, base, 1));
    {
        Params aggro = base; aggro.growthW = 2.5;
        oppModels.push_back(policy(sf, aggro, aggro, 1));
        Params attr = base; attr.enemyBonus = 150.0;
        oppModels.push_back(policy(sf, attr, attr, 1));
    }
    double bestScore = -1e18;
    std::vector<Order> bestOrders;
    auto tryCandidate = [&](const Params& cp) {
        std::vector<Order> orders = policy(s, cp, base, 1);
        double sc = 0.0;
        for (const auto& om : oppModels) {
            State s1 = step(s, orders, om);
            sc += rolloutEval(s1, base, H);
        }
        sc /= (double)oppModels.size();
        if (sc > bestScore) { bestScore = sc; bestOrders = std::move(orders); }
    };
    tryCandidate(base);
    for (const auto& cp : makeVariations(base)) {
        if (elapsedMs() > budget) break;
        tryCandidate(cp);
    }
    if (bestOrders.empty()) bestOrders = policy(s, base, base, 0);
    return bestOrders;
#endif
}
