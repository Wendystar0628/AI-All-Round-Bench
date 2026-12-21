#include "engine.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
#include <utility>
#include <vector>

namespace {

constexpr int MAXOFF = 20; // arrival offsets 0..19 (max distance 20 -> offset 19)
#ifndef RESERVE_MAXD
#define RESERVE_MAXD 12
#endif
#ifndef RESERVE_PCT
#define RESERVE_PCT 100
#endif
#ifndef USE_ANSWERABLE
#define USE_ANSWERABLE 1
#endif
#ifndef ENEMY_TW
#define ENEMY_TW 0.2
#endif
#ifndef PAIR_GAIN_MIN
#define PAIR_GAIN_MIN 0.05
#endif
#ifndef ANSWER_PCT
#define ANSWER_PCT 0
#endif
#ifndef GARRISON
#define GARRISON 0
#endif
#ifndef FRIEND_CREDIT_PCT
#define FRIEND_CREDIT_PCT 100
#endif
#ifndef FPCT
#define FPCT 40
#endif
#ifndef UNFREEZE_DIST
#define UNFREEZE_DIST 0
#endif
#ifndef POS_BONUS
#define POS_BONUS 0
#endif

using ArrOff = std::array<int, MAXOFF>;
using BaseNode = std::array<std::array<int, 3>, MAXOFF>;

struct Traj {
    int owner[MAXOFF + 1]{};
    int troops[MAXOFF + 1]{};
    int ourSum[MAXOFF + 1]{};
    int enemySum[MAXOFF + 1]{};
};

struct Planner {
    const State& s;
    int n = 0;
    int turn = 0, maxTurns = 0;
    int Hmax = 0; // max offset resolving by game end (max_turns - turn)
    int Lsim = 0; // max offset simulated (<= 19, <= Hmax)

    std::vector<BaseNode> base; // existing fleets by arrival offset
    std::vector<ArrOff> ourNew; // our planned new arrivals by offset
    std::vector<int> outTot;    // our planned new outgoing per node
    std::vector<Order> orders;
    long long baseInflight = 0;
    long long newInflight = 0;

    explicit Planner(const State& st) : s(st) { init(); }

    void init() {
        n = (int)s.nodes.size();
        turn = s.turn;
        maxTurns = s.max_turns;
        Hmax = std::max(0, maxTurns - turn);
        Lsim = std::min(MAXOFF - 1, Hmax);
        base.assign(n, {});
        ourNew.assign(n, {});
        outTot.assign(n, 0);
        for (const auto& f : s.fleets) {
            int off = f.turns_left - 1;
            if (off < 0) off = 0;
            if (off <= Hmax && off <= MAXOFF - 1) {
                base[f.to][off][f.owner] += f.troops;
            } else {
                baseInflight += (f.owner == 1 ? (long long)f.troops : -(long long)f.troops);
            }
        }
    }

    Traj simulateNode(int i, const ArrOff& add, int out, int extraEnemyOff1 = 0,
                      int extraEnemyOff = -1, int extraEnemyAmt = 0) const {
        Traj tr;
        int owner = s.nodes[i].owner;
        int troops = s.nodes[i].troops - out;
        if (troops < 0) troops = 0;
        const int g = s.nodes[i].growth;
        for (int off = 0; off <= Lsim; ++off) {
            if (owner != 0) troops += g;
            int sums[3] = {0, 0, 0};
            bool part[3] = {false, false, false};
            part[owner] = true;
            sums[owner] += troops;
            int a1 = base[i][off][1] + add[off];
            int a2 = base[i][off][2] + (off == 1 ? extraEnemyOff1 : 0);
            if (off == extraEnemyOff) a2 += extraEnemyAmt;
            bool any = false;
            if (a1 > 0) { sums[1] += a1; part[1] = true; any = true; }
            if (a2 > 0) { sums[2] += a2; part[2] = true; any = true; }
            tr.ourSum[off] = sums[1];
            tr.enemySum[off] = sums[2];
            if (any) {
                int owners[3], cnt = 0;
                for (int o = 0; o < 3; ++o) if (part[o]) owners[cnt++] = o;
                for (int a = 1; a < cnt; ++a) {
                    int key = owners[a];
                    int b = a - 1;
                    while (b >= 0 && (sums[owners[b]] < sums[key] ||
                                      (sums[owners[b]] == sums[key] && owners[b] > key))) {
                        owners[b + 1] = owners[b];
                        --b;
                    }
                    owners[b + 1] = key;
                }
                int top = sums[owners[0]];
                int second = (cnt > 1) ? sums[owners[1]] : 0;
                if (cnt > 1 && top == second) {
                    troops = 0; // owner unchanged
                } else {
                    owner = owners[0];
                    troops = top - second;
                }
            }
            tr.owner[off] = owner;
            tr.troops[off] = troops;
        }
        return tr;
    }

    long long nodeContrib(int i, const ArrOff& add, int out,
                          int extraEnemyOff1 = 0, int extraEnemyOff = -1,
                          int extraEnemyAmt = 0) const {
        Traj tr = simulateNode(i, add, out, extraEnemyOff1, extraEnemyOff, extraEnemyAmt);
        int owner = tr.owner[Lsim];
        long long troops = tr.troops[Lsim];
        if (owner != 0 && Hmax > Lsim) {
            troops += (long long)s.nodes[i].growth * (Hmax - Lsim);
        }
        if (owner == 1) return troops;
        if (owner == 2) return -troops;
        return 0;
    }

    long long objective() const {
        long long val = baseInflight + newInflight;
        for (int i = 0; i < n; ++i) val += nodeContrib(i, ourNew[i], outTot[i]);
        return val;
    }

    bool survives(int i, const ArrOff& add, int out, int extraEnemyOff1 = 0,
                  int extraEnemyOff = -1, int extraEnemyAmt = 0) const {
        Traj tr = simulateNode(i, add, out, extraEnemyOff1, extraEnemyOff, extraEnemyAmt);
        for (int off = 0; off <= Lsim; ++off) {
            if (tr.owner[off] != 1) return false;
        }
        return true;
    }

    // Max total outgoing x in [loStart, maxTroops] keeping node i owned by us.
    // Returns -1 if even loStart fails.
    int maxOut(int i, const ArrOff& add, int maxTroops, int loStart,
               int extraEnemyOff1 = 0) const {
        if (loStart > maxTroops) return -1;
        if (!survives(i, add, loStart, extraEnemyOff1)) return -1;
        if (survives(i, add, maxTroops, extraEnemyOff1)) return maxTroops;
        int lo = loStart, hi = maxTroops;
        while (lo + 1 < hi) {
            int mid = (lo + hi) / 2;
            if (survives(i, add, mid, extraEnemyOff1)) lo = mid;
            else hi = mid;
        }
        return lo;
    }

    int earliestLoss(int i, const ArrOff& add, int out) const {
        Traj tr = simulateNode(i, add, out);
        for (int off = 0; off <= Lsim; ++off) {
            if (tr.owner[off] != 1) return off;
        }
        return -1;
    }

    void addOrder(int f, int t, int x, ArrOff* targetAdd = nullptr) {
        if (x <= 0 || f == t) return;
        int off = s.dist[f][t] - 1;
        outTot[f] += x;
        if (off >= 0 && off <= Hmax && off <= MAXOFF - 1) {
            if (targetAdd) (*targetAdd)[off] += x;
            else ourNew[t][off] += x;
        } else {
            newInflight += x;
        }
        orders.push_back({f, t, x});
    }
};

struct Option {
    int k;
    int x;
    long long dv;
};

struct TargetMission {
    int j = -1;
    std::vector<Option> opts; // sorted by dv desc
};

} // namespace

std::vector<Order> decide(const State& s) {
    const int n = (int)s.nodes.size();
    if (n <= 0) return {};
    if (s.turn >= s.max_turns) return {};

    Planner P(s);

    // ---------------- Defense against known enemy fleets ----------------
    std::vector<char> doomed(n, 0);
    for (int outer = 0; outer < n + 2; ++outer) {
        int target = -1;
        int bestLoss = 1000000;
        long long bestVal = -1;
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner != 1 || doomed[i]) continue;
            int loss = P.earliestLoss(i, P.ourNew[i], P.outTot[i]);
            if (loss < 0) continue;
            long long val = 1LL * s.nodes[i].growth * 1000 + s.nodes[i].troops;
            if (loss < bestLoss || (loss == bestLoss && val > bestVal)) {
                bestLoss = loss;
                bestVal = val;
                target = i;
            }
        }
        if (target < 0) break;

        auto trialNew = P.ourNew;
        auto trialOut = P.outTot;
        std::vector<Order> trialOrders;
        bool ok = false;
        bool impossible = false;

        for (int step = 0; step <= MAXOFF + 2; ++step) {
            Traj tr = P.simulateNode(target, trialNew[target], trialOut[target]);
            int lossOff = -1;
            int deficit = 0;
            for (int off = 0; off <= P.Lsim; ++off) {
                if (tr.owner[off] != 1) {
                    lossOff = off;
                    deficit = tr.enemySum[off] - tr.ourSum[off];
                    break;
                }
            }
            if (lossOff < 0) { ok = true; break; }
            if (deficit <= 0) deficit = 1;
            if (lossOff == 0) { impossible = true; break; }

            struct Src { int j, off, slack; bool ds; };
            std::vector<Src> srcs;
            for (int j = 0; j < n; ++j) {
                if (j == target || s.nodes[j].owner != 1) continue;
                int d = s.dist[j][target];
                int off = d - 1;
                if (off < 1 || off > lossOff) continue;
                int cap = 0;
                bool ds = doomed[j] != 0;
                if (ds) {
                    cap = std::max(0, s.nodes[j].troops - trialOut[j]);
                } else {
                    int mo = P.maxOut(j, trialNew[j], s.nodes[j].troops, trialOut[j], 0);
                    if (mo >= 0) cap = mo - trialOut[j];
                }
                if (cap > 0) srcs.push_back({j, off, cap, ds});
            }
            std::sort(srcs.begin(), srcs.end(), [](const Src& a, const Src& b) {
                if (a.off != b.off) return a.off < b.off;
                if (a.ds != b.ds) return a.ds > b.ds;
                return a.slack > b.slack;
            });
            int need = deficit;
            for (const auto& sc : srcs) {
                if (need <= 0) break;
                int x = std::min(need, sc.slack);
                if (x <= 0) continue;
                trialNew[target][sc.off] += x;
                trialOut[sc.j] += x;
                trialOrders.push_back({sc.j, target, x});
                need -= x;
            }
            if (need > 0) { impossible = true; break; }
        }

        if (ok) {
            P.ourNew = std::move(trialNew);
            P.outTot = std::move(trialOut);
            for (const auto& o : trialOrders) P.orders.push_back(o);
        } else {
            (void)impossible;
            doomed[target] = 1;
        }
    }

    auto chooseHubs = [&]() -> std::vector<int> {
        std::vector<int> projOwner(n, 0);
        for (int i = 0; i < n; ++i) {
            Traj tr = P.simulateNode(i, P.ourNew[i], P.outTot[i]);
            projOwner[i] = tr.owner[P.Lsim];
        }
        std::vector<int> hubCand;
        for (int i = 0; i < n; ++i) {
            if (projOwner[i] == 1 && s.nodes[i].owner == 1) hubCand.push_back(i);
        }
        std::vector<double> targetW(n, 0.0);
        {
            double Hscale = (double)(P.Hmax + 1);
            for (int e = 0; e < n; ++e) {
                if (projOwner[e] == 2) {
                    targetW[e] = ENEMY_TW * s.nodes[e].growth * Hscale;
                } else if (projOwner[e] == 0) {
                    int ourMin = 1000000, enemyMin = 1000000;
                    for (int i = 0; i < n; ++i) {
                        if (s.nodes[i].owner == 1) ourMin = std::min(ourMin, s.dist[i][e]);
                        else if (s.nodes[i].owner == 2) enemyMin = std::min(enemyMin, s.dist[i][e]);
                    }
                    if (ourMin < enemyMin) {
                        double val = s.nodes[e].growth * Hscale - s.nodes[e].troops;
                        if (val > 0) targetW[e] = val;
                    }
                }
            }
        }
        std::vector<int> result;
        if (hubCand.empty()) return result;
        int m = (int)hubCand.size();
        const double SRC_COEF = 0.3;
        auto targetCost = [&](int a, int b) {
            double obj = 0;
            for (int e = 0; e < n; ++e) {
                if (targetW[e] > 0)
                    obj += targetW[e] * (double)std::min(s.dist[e][a], s.dist[e][b]);
            }
            return obj;
        };
        auto srcCost = [&](int a, int b) {
            double obj = 0;
            for (int i = 0; i < n; ++i) {
                if (s.nodes[i].owner != 1) continue;
                obj += (double)std::min(s.dist[i][a], s.dist[i][b]);
            }
            return SRC_COEF * obj;
        };
        double bestSingleObj = 1e30;
        int singleHub = hubCand[0];
        for (int h : hubCand) {
            double obj = targetCost(h, h) + srcCost(h, h);
            if (obj < bestSingleObj) {
                bestSingleObj = obj;
                singleHub = h;
            }
        }
        double bestPairObj = 1e30;
        double bestPairTC = 1e30;
        int pairA = singleHub, pairB = singleHub;
        for (int ia = 0; ia < m; ++ia) {
            for (int ib = ia + 1; ib < m; ++ib) {
                int a = hubCand[ia], b = hubCand[ib];
                double tc = targetCost(a, b);
                double obj = tc + srcCost(a, b);
                if (obj < bestPairObj) {
                    bestPairObj = obj;
                    bestPairTC = tc;
                    pairA = a;
                    pairB = b;
                }
            }
        }
        double singleTC = targetCost(singleHub, singleHub);
        if (m >= 2 && bestPairTC < singleTC * (1.0 - PAIR_GAIN_MIN)) {
            result.push_back(pairA);
            result.push_back(pairB);
        } else {
            result.push_back(singleHub);
        }
        return result;
    };
    std::vector<int> prelimHubs = chooseHubs();
    std::vector<char> isHub(n, 0);
    for (int h : prelimHubs) isHub[h] = 1;

    // ---------------- Available offense budget ----------------
    auto survivesReserveWith = [&](int i, const ArrOff& add, int out,
                                   const std::vector<ArrOff>& newV,
                                   const std::vector<int>& outV) -> bool {
        if (!P.survives(i, add, out)) return false;
        for (int d = 2; d <= 20; ++d) {
            if (d > RESERVE_MAXD) continue;
            long long sumE = 0;
            bool any = false;
            for (int e = 0; e < n; ++e) {
                if (s.nodes[e].owner == 2 && s.dist[e][i] == d) {
                    sumE += s.nodes[e].troops;
                    any = true;
                }
            }
            if (any && d - 1 <= P.Lsim) {
                if (sumE > 1000000000LL) sumE = 1000000000LL;
                long long credit = 0;
                for (int f = 0; f < n; ++f) {
                    if (f == i || s.nodes[f].owner != 1) continue;
                    if (s.dist[f][i] <= d - 1) {
                        long long availF = std::max(0, s.nodes[f].troops - outV[f]);
                        credit += availF;
                    }
                }
                credit = (credit * FRIEND_CREDIT_PCT) / 100;
                long long eff = sumE - credit;
                if (eff <= 0) continue;
                long long amt = (eff * RESERVE_PCT + 99) / 100;
                if (amt <= 0) continue;
                if (!P.survives(i, add, out, 0, d - 1, (int)amt)) return false;
            }
        }
        return true;
    };
    auto survivesReserve = [&](int i, const ArrOff& add, int out) -> bool {
        return survivesReserveWith(i, add, out, P.ourNew, P.outTot);
    };
    auto maxOutRes = [&](int i, int loStart) -> int {
        int maxT = s.nodes[i].troops;
        if (loStart > maxT) return -1;
        if (!survivesReserve(i, P.ourNew[i], loStart)) return -1;
        if (survivesReserve(i, P.ourNew[i], maxT)) return maxT;
        int lo = loStart, hi = maxT;
        while (lo + 1 < hi) {
            int mid = (lo + hi) / 2;
            if (survivesReserve(i, P.ourNew[i], mid)) lo = mid;
            else hi = mid;
        }
        return lo;
    };
    std::vector<int> avail(n, 0);
    for (int i = 0; i < n; ++i) {
        if (s.nodes[i].owner != 1) continue;
        if (doomed[i]) {
            avail[i] = std::max(0, s.nodes[i].troops - P.outTot[i]);
        } else {
            int ms = maxOutRes(i, P.outTot[i]);
            if (ms < 0) {
                // Even retaining everything cannot survive a full attack from
                // a nearby enemy hub. For non-hub nodes, keeping frozen is
                // pointless; let the troops flow toward our hub instead.
                int hubD = 1000000, enemyD = 1000000;
                for (int h : prelimHubs) {
                    hubD = std::min(hubD, s.dist[i][h]);
                }
                for (int e = 0; e < n; ++e) {
                    if (s.nodes[e].owner == 2) enemyD = std::min(enemyD, s.dist[i][e]);
                }
                bool safeMove = (hubD <= enemyD + UNFREEZE_DIST);
                if (!isHub[i] && safeMove) avail[i] = std::max(0, s.nodes[i].troops - P.outTot[i]);
                else avail[i] = 0;
            }
            else {
                int capped = std::min(ms, std::max(0, s.nodes[i].troops - GARRISON));
                avail[i] = std::max(0, capped - P.outTot[i]);
            }
        }
    }

    // ---------------- Build missions ----------------
    std::vector<TargetMission> missions;
    for (int j = 0; j < n; ++j) {
        if (s.nodes[j].owner == 1) continue;
        Traj baseTr = P.simulateNode(j, P.ourNew[j], P.outTot[j]);
        if (baseTr.owner[P.Lsim] == 1) continue;
        long long oldC = P.nodeContrib(j, P.ourNew[j], P.outTot[j]);
        int enemyMinDist = 1000000;
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner == 2) enemyMinDist = std::min(enemyMinDist, s.dist[i][j]);
        }
        if (s.nodes[j].owner == 0) {
            int ourMin = 1000000;
            for (int i = 0; i < n; ++i) {
                if (s.nodes[i].owner == 1) ourMin = std::min(ourMin, s.dist[i][j]);
            }
            if (enemyMinDist < 1000000 && ourMin >= enemyMinDist) continue;
        }
        // For neutral nodes, estimate the earliest offset at which the opponent
        // could newly capture it from current enemy nodes (assuming they hold
        // and accumulate). Avoid hopeless races to enemy-side neutrals.
        int enemyEta = 1000000;
        if (s.nodes[j].owner == 0) {
            int need = s.nodes[j].troops;
            for (int k = 1; k <= P.Lsim; ++k) {
                long long f = 0;
                for (int e = 0; e < n; ++e) {
                    if (s.nodes[e].owner != 2) continue;
                    int off = s.dist[e][j] - 1;
                    if (off <= k) {
                        int wait = k - off;
                        f += s.nodes[e].troops + 1LL * wait * s.nodes[e].growth;
                    }
                }
                if (f > need) { enemyEta = k; break; }
            }
        }
        TargetMission tm;
        tm.j = j;
        int minFriendly = 1000000;
        for (int i = 0; i < n; ++i) {
            if (i != j && s.nodes[i].owner == 1) {
                minFriendly = std::min(minFriendly, s.dist[i][j]);
            }
        }
        for (int k = 1; k <= P.Lsim; ++k) {
            if (s.nodes[j].owner == 0 && k >= enemyEta) continue;
            if (s.nodes[j].owner == 0 && enemyMinDist < 1000000 && (k + 1) >= enemyMinDist) continue;
            int extraE = 0;
            if (s.nodes[j].owner == 2) {
                long long fpred = 0;
                for (int e = 0; e < n; ++e) {
                    if (s.nodes[e].owner != 2 || e == j) continue;
                    int off = s.dist[e][j] - 1;
                    if (off <= k) {
                        fpred += s.nodes[e].troops + 1LL * (k - off) * s.nodes[e].growth;
                        if (fpred > 1000000000LL) { fpred = 1000000000LL; break; }
                    }
                }
                extraE = (int)((fpred * FPCT) / 100);
            }
            int cap = 0;
            for (int i = 0; i < n; ++i) {
                if (s.nodes[i].owner != 1 || avail[i] <= 0) continue;
                if (s.dist[i][j] - 1 == k) cap += avail[i];
            }
            if (cap <= 0) continue;
            ArrOff add = P.ourNew[j];
            add[k] += cap;
            int eOff = (extraE > 0 ? k : -1);
            Traj trMax = P.simulateNode(j, add, P.outTot[j], 0, eOff, extraE);
            if (trMax.owner[P.Lsim] != 1) continue;
            int lo = 0, hi = cap;
            while (lo + 1 < hi) {
                int mid = (lo + hi) / 2;
                ArrOff a2 = P.ourNew[j];
                a2[k] += mid;
                Traj t2 = P.simulateNode(j, a2, P.outTot[j], 0, eOff, extraE);
                if (t2.owner[P.Lsim] == 1) hi = mid;
                else lo = mid;
            }
            int xmin = hi;
            ArrOff a3 = P.ourNew[j];
            a3[k] += xmin;
            Traj trX = P.simulateNode(j, a3, P.outTot[j], 0, eOff, extraE);
            int extraHold = 0;
            if (trX.owner[k] == 1) {
                long long s0 = trX.troops[k];
                long long sreq = 0;
                int gJ = s.nodes[j].growth;
                for (int d = 2; d <= 20; ++d) {
                    long long E = 0, G = 0;
                    bool any = false;
                    for (int e = 0; e < n; ++e) {
                        if (e != j && s.nodes[e].owner == 2 && s.dist[e][j] == d) {
                            E += s.nodes[e].troops;
                            G += s.nodes[e].growth;
                            any = true;
                        }
                    }
                    if (!any) continue;
                    if (s.nodes[j].owner == 0) {
                        long long credit = 0;
                        for (int f = 0; f < n; ++f) {
                            if (f == j || s.nodes[f].owner != 1) continue;
                            if (s.dist[f][j] <= d - 1) {
                                credit += std::max(0, s.nodes[f].troops - P.outTot[f]);
                            }
                        }
                        credit = (credit * FRIEND_CREDIT_PCT) / 100;
                        E = std::max(0LL, E - credit);
                        if (E <= 0) continue;
                    } else {
                        if (d - 1 >= minFriendly) continue; // can reinforce next turn
                    }
                    int s0launch = std::max(0, k - d + 2);
                    int A0 = s0launch + d - 1;
                    if (A0 > k && A0 <= P.Hmax) {
                        long long amount = E + 1LL * s0launch * G;
                        long long req = amount - 1LL * (A0 - k) * gJ;
                        if (req > sreq) sreq = req;
                    }
                    int s1launch = k + 1;
                    int A1 = k + d;
                    if (A1 <= P.Hmax) {
                        long long amount = E + 1LL * s1launch * G;
                        long long req = amount - 1LL * d * gJ;
                        if (req > sreq) sreq = req;
                    }
                }
                if (sreq > 1000000000LL) sreq = 1000000000LL;
                if (sreq > s0) {
                    long long needX = sreq - s0;
                    if (needX > 1000000000LL) needX = 1000000000LL;
                    extraHold = (int)needX;
                }
            }
            int xfinal = xmin + extraHold;
            if (xfinal > cap) continue;
            ArrOff a4 = P.ourNew[j];
            a4[k] += xfinal;
            long long newC = P.nodeContrib(j, a4, P.outTot[j], 0, eOff, extraE);
            long long dv = newC - oldC - xfinal + extraE;
            if (s.nodes[j].owner == 0 && enemyMinDist < 1000000) {
                int margin = enemyMinDist - (k + 1);
                if (margin > 0) dv += 1LL * POS_BONUS * margin;
            }
            if (dv <= 0) continue;
            tm.opts.push_back({k, xfinal, dv});
        }
        if (tm.opts.empty()) continue;
        std::sort(tm.opts.begin(), tm.opts.end(), [](const Option& a, const Option& b) {
            if (a.dv != b.dv) return a.dv > b.dv;
            return a.x < b.x;
        });
        missions.push_back(std::move(tm));
    }

    // ---------------- Select a feasible subset of missions ----------------
    struct Selected {
        int j;
        int k;
        int x;
        long long dv;
        std::vector<std::pair<int, int>> alloc;
    };

    const int M = (int)missions.size();
    auto runOrder = [&](const std::vector<int>& order, int mode) -> std::pair<long long, std::vector<Selected>> {
        std::vector<int> rem = avail;
        std::vector<Selected> chosen;
        long long totalDv = 0;
        for (int idx : order) {
            const auto& tm = missions[idx];
            int j = tm.j;
            // choose best option (sorted by dv) that fits
            const Option* pick = nullptr;
            for (const auto& op : tm.opts) {
                int need = op.x;
                int sum = 0;
                for (int i = 0; i < n; ++i) {
                    if (s.nodes[i].owner != 1 || rem[i] <= 0) continue;
                    if (s.dist[i][j] - 1 == op.k) sum += rem[i];
                }
                if (sum >= need) {
                    if (mode == 1) {
                        // among feasible choose best ratio perhaps; just take first by dv (sorted)
                    }
                    pick = &op;
                    break;
                }
            }
            if (!pick) continue;
            // allocate from largest remaining in group
            std::vector<int> group;
            for (int i = 0; i < n; ++i) {
                if (s.nodes[i].owner != 1 || rem[i] <= 0) continue;
                if (s.dist[i][j] - 1 == pick->k) group.push_back(i);
            }
            std::sort(group.begin(), group.end(), [&](int a, int b) {
                if (rem[a] != rem[b]) return rem[a] > rem[b];
                return a < b;
            });
            int need = pick->x;
            Selected sel;
            sel.j = j;
            sel.k = pick->k;
            sel.x = pick->x;
            sel.dv = pick->dv;
            for (int src : group) {
                if (need <= 0) break;
                int take = std::min(need, rem[src]);
                if (take <= 0) continue;
                rem[src] -= take;
                need -= take;
                sel.alloc.push_back({src, take});
            }
            chosen.push_back(std::move(sel));
            totalDv += pick->dv;
        }
        return {totalDv, chosen};
    };

    std::vector<int> baseOrder(M);
    for (int i = 0; i < M; ++i) baseOrder[i] = i;

    auto sortBy = [&](int heuristic) {
        std::vector<int> ord = baseOrder;
        std::sort(ord.begin(), ord.end(), [&](int a, int b) {
            const auto& A = missions[a];
            const auto& B = missions[b];
            const auto& oa = A.opts[0];
            const auto& ob = B.opts[0];
            double ra = (double)oa.dv / std::max(1, oa.x);
            double rb = (double)ob.dv / std::max(1, ob.x);
            if (heuristic == 0) {
                if (oa.dv != ob.dv) return oa.dv > ob.dv;
            } else if (heuristic == 1) {
                if (ra != rb) return ra > rb;
            } else if (heuristic == 2) {
                double sa = oa.dv / std::sqrt((double)std::max(1, oa.x));
                double sb = ob.dv / std::sqrt((double)std::max(1, ob.x));
                if (sa != sb) return sa > sb;
            } else if (heuristic == 3) {
                int ga = (s.nodes[A.j].owner == 2 ? 2 : 1) * s.nodes[A.j].growth;
                int gb = (s.nodes[B.j].owner == 2 ? 2 : 1) * s.nodes[B.j].growth;
                if (ga != gb) return ga > gb;
                if (oa.dv != ob.dv) return oa.dv > ob.dv;
            } else {
                double sa = (double)oa.dv / std::pow((double)std::max(1, oa.x), 0.7);
                double sb = (double)ob.dv / std::pow((double)std::max(1, ob.x), 0.7);
                if (sa != sb) return sa > sb;
            }
            if (oa.dv != ob.dv) return oa.dv > ob.dv;
            return A.j < B.j;
        });
        return ord;
    };

    long long bestTotalDv = 0;
    std::vector<Selected> bestChosen;
    bool haveBest = false;
    for (int h = 0; h < 5; ++h) {
        int mode = (h == 1 ? 1 : 0);
        auto res = runOrder(sortBy(h), mode);
        if (!haveBest || res.first > bestTotalDv) {
            haveBest = true;
            bestTotalDv = res.first;
            bestChosen = std::move(res.second);
        }
    }

    // Apply chosen missions
    for (const auto& sel : bestChosen) {
        for (const auto& pr : sel.alloc) {
            int src = pr.first;
            int amt = pr.second;
            if (amt <= 0) continue;
            int off = s.dist[src][sel.j] - 1;
            P.outTot[src] += amt;
            if (off >= 0 && off <= P.Hmax && off <= MAXOFF - 1) {
                P.ourNew[sel.j][off] += amt;
            } else {
                P.newInflight += amt;
            }
            P.orders.push_back({src, sel.j, amt});
            avail[src] -= amt;
        }
    }

    // ---------------- Route leftover surplus toward hubs ----------------
    std::vector<int> projOwner(n, 0);
    for (int i = 0; i < n; ++i) {
        Traj tr = P.simulateNode(i, P.ourNew[i], P.outTot[i]);
        projOwner[i] = tr.owner[P.Lsim];
    }
    std::vector<int> hubs = chooseHubs();
    if (!hubs.empty()) {
        // Local savers: keep surplus at nodes that can soon capture a nearby
        // worthwhile neutral on their own.
        std::vector<char> saver(n, 0);
        for (int j = 0; j < n; ++j) {
            if (s.nodes[j].owner != 0 || projOwner[j] == 1) continue;
            int ourMin = 1000000, enemyMin = 1000000;
            for (int i = 0; i < n; ++i) {
                if (s.nodes[i].owner == 1) ourMin = std::min(ourMin, s.dist[i][j]);
                else if (s.nodes[i].owner == 2) enemyMin = std::min(enemyMin, s.dist[i][j]);
            }
            if (enemyMin < 1000000 && ourMin >= enemyMin) continue;
            int enemyEtaJ = 1000000;
            {
                int need = s.nodes[j].troops;
                for (int k = 1; k <= P.Lsim; ++k) {
                    long long f = 0;
                    for (int e = 0; e < n; ++e) {
                        if (s.nodes[e].owner != 2) continue;
                        int off = s.dist[e][j] - 1;
                        if (off <= k) {
                            int wait = k - off;
                            f += s.nodes[e].troops + 1LL * wait * s.nodes[e].growth;
                        }
                    }
                    if (f > need) { enemyEtaJ = k; break; }
                }
            }
            int enemyFleetToJ = 0, ourFleetToJ = 0;
            for (const auto& f : s.fleets) {
                if (f.to == j) {
                    if (f.owner == 2) enemyFleetToJ += f.troops;
                    else ourFleetToJ += f.troops;
                }
            }
            int required = s.nodes[j].troops + 1 + enemyFleetToJ - ourFleetToJ;
            if (required <= 0) continue;
            int bestSrc = -1, bestArr = 1000000;
            for (int i = 0; i < n; ++i) {
                if (s.nodes[i].owner != 1 || doomed[i] || avail[i] <= 0) continue;
                int d = s.dist[i][j];
                if (d > 8) continue;
                int gI = std::max(1, s.nodes[i].growth);
                int turns = 0;
                if (avail[i] < required) turns = (required - avail[i] + gI - 1) / gI;
                if (turns > 10) continue;
                int arrOff = turns + d - 1;
                if (arrOff > P.Hmax) continue;
                long long val = 1LL * s.nodes[j].growth * (P.Hmax - arrOff) - s.nodes[j].troops;
                if (val <= 0) continue;
                if (arrOff >= enemyEtaJ) continue;
                if (arrOff < bestArr) {
                    bestArr = arrOff;
                    bestSrc = i;
                }
            }
            if (bestSrc >= 0) saver[bestSrc] = 1;
        }
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner != 1) continue;
            int amt = avail[i];
            if (amt <= 0) continue;
            if (saver[i]) continue;
            int hub = hubs[0];
            int bestD = s.dist[i][hubs[0]];
            for (int h : hubs) {
                int d = s.dist[i][h];
                if (d < bestD) {
                    bestD = d;
                    hub = h;
                }
            }
            if (hub == i) continue;
            int off = s.dist[i][hub] - 1;
            P.outTot[i] += amt;
            if (off >= 0 && off <= P.Hmax && off <= MAXOFF - 1) {
                P.ourNew[hub][off] += amt;
            } else {
                P.newInflight += amt;
            }
            P.orders.push_back({i, hub, amt});
            avail[i] = 0;
        }
    }

    // ---------------- Validate and emit ----------------
    std::vector<int> remain(n, 0);
    for (int i = 0; i < n; ++i) remain[i] = (s.nodes[i].owner == 1 ? s.nodes[i].troops : 0);
    std::vector<Order> out;
    out.reserve(P.orders.size());
    for (const auto& o : P.orders) {
        if (o.from < 0 || o.from >= n || o.to < 0 || o.to >= n || o.from == o.to || o.troops <= 0) continue;
        if (remain[o.from] < o.troops) continue;
        remain[o.from] -= o.troops;
        out.push_back(o);
        if ((int)out.size() >= 1000) break;
    }
    return out;
}
