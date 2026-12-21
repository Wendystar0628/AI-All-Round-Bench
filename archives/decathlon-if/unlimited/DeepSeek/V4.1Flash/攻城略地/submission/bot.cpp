#include "engine.hpp"
#include <algorithm>
#include <cmath>
#include <cstring>
#include <vector>

#ifdef SIEGE_DEBUG
#include <cstdio>
#define DBG(...) std::fprintf(stderr, __VA_ARGS__)
#else
#define DBG(...) ((void)0)
#endif

namespace {

constexpr int MAXN = 24;
constexpr int MAXT = 210;
constexpr int INF = 1000000000;

// ------------------------------------------------------------------ tunables
#ifndef P_ENEMYVAL
#define P_ENEMYVAL 1.5
#endif
#ifndef P_DECAY
#define P_DECAY 0.03
#endif
#ifndef P_REQBIAS
#define P_REQBIAS 2.0
#endif
#ifndef P_RESERVE
#define P_RESERVE 0.35
#endif
#ifndef P_DEFMARGIN
#define P_DEFMARGIN 0.10
#endif
#ifndef P_DEFMARGIN2
#define P_DEFMARGIN2 1
#endif
#ifndef P_DEFRATIO
#define P_DEFRATIO 3.0
#endif
#ifndef P_FLOW
#define P_FLOW 1
#endif
#ifndef P_FLOWMINPOT
#define P_FLOWMINPOT 2
#endif
#ifndef P_HUBDIST
#define P_HUBDIST 8
#endif
#ifndef P_FLOWMAXJUMP
#define P_FLOWMAXJUMP 99
#endif
#ifndef P_EVAC
#define P_EVAC 1
#endif
#ifndef P_MAXD
#define P_MAXD 20
#endif
#ifndef P_DEFEXACT
#define P_DEFEXACT 0
#endif
#ifndef P_DEFDIST
#define P_DEFDIST 2
#endif
#ifndef P_RESD
#define P_RESD 2
#endif
#ifndef P_STOCK
#define P_STOCK 0.0
#endif
#ifndef P_ATKMARGIN
#define P_ATKMARGIN 0.0
#endif
#ifndef P_LASTBONUS
#define P_LASTBONUS 100000.0
#endif
#ifndef P_MISSIOND
#define P_MISSIOND 0
#endif
#ifndef P_FLOWFRAC
#define P_FLOWFRAC 1.0
#endif
#ifndef P_SIDE
#define P_SIDE 0
#endif
#ifndef P_RACE
#define P_RACE 1
#endif
#ifndef P_SAFESTRIKE
#define P_SAFESTRIKE 0
#endif
#ifndef P_SAFEBONUS
#define P_SAFEBONUS 1.0
#endif
#ifndef P_OVERWHELM
#define P_OVERWHELM 2.5
#endif
#ifndef P_ENEMYFRAC
#define P_ENEMYFRAC 0.7
#endif
#ifndef P_SAVEFLOW
#define P_SAVEFLOW 0
#endif
#ifndef P_SAVEDIST
#define P_SAVEDIST 7
#endif
#ifndef P_GWEIGHT
#define P_GWEIGHT 0.0
#endif
#ifndef P_REACTFRAC
#define P_REACTFRAC 1.0
#endif
#ifndef P_SCOREPOW
#define P_SCOREPOW 0.5
#endif
#ifndef P_POSBONUS
#define P_POSBONUS 0.5
#endif
#ifndef P_HUBR2
#define P_HUBR2 16
#endif
#ifndef P_STRICTANY
#define P_STRICTANY 0
#endif
#ifndef P_OFFCAP
#define P_OFFCAP 0.2
#endif
#ifndef P_HOMEBANK
#define P_HOMEBANK 0.0
#endif
#ifndef P_ENEMYMAXD
#define P_ENEMYMAXD 99
#endif
#ifndef P_NEUTRALS
#define P_NEUTRALS 1.0
#endif
#ifndef P_ENEMYSTART
#define P_ENEMYSTART 0
#endif
#ifndef P_TWOPHASE
#define P_TWOPHASE 1
#endif
#ifndef P_STRICTNEUTRAL
#define P_STRICTNEUTRAL 0
#endif

struct Mission {
    int target = -1;
    int arrive = 0;
    int req = 0;
    int send = 0;
    int owner = 0;
    int push = 0;
    int src = -1;
    double score = 0.0;
};

struct Bot {
    int n = 0, T = 0, MT = 0;
    int g[MAXN];
    int dst[MAXN][MAXN];
    int ehome = 1, myhome = 0;

    // battle forecast with no new orders from either side
    signed char fOwn[MAXT][MAXN];
    int fTr[MAXT][MAXN];
    int ar1[MAXT][MAXN];
    int ar2[MAXT][MAXN];

    int avail[MAXN];
    int reserve[MAXN];
    int usedDef[MAXN];
    bool doomed[MAXN];
    int fallTurn[MAXN];

    std::vector<Order> out;
    bool debug = false;

    void init(const State& s) {
        n = (int)s.nodes.size();
        T = s.turn;
        MT = s.max_turns;
        for (int i = 0; i < n; ++i) {
            g[i] = s.nodes[i].growth;
            for (int j = 0; j < n; ++j) dst[i][j] = s.dist[i][j];
            avail[i] = 0;
            reserve[i] = 0;
            usedDef[i] = 0;
            doomed[i] = false;
            fallTurn[i] = MT + 1;
        }
        // homes
        myhome = 0;
        ehome = 1;
        int best = INF;
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner == 1) { myhome = i; break; }
        }
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner == 2) { ehome = i; break; }
        }
        (void)best;
        out.clear();
    }

    static void resolve(int curOwner, int base, int a1, int a2, signed char& no, int& nt) {
        int sums[3] = {0, 0, 0};
        bool part[3] = {false, false, false};
        sums[curOwner] += base;
        part[curOwner] = true;
        if (a1 > 0) { sums[1] += a1; part[1] = true; }
        if (a2 > 0) { sums[2] += a2; part[2] = true; }
        int bo = -1, bv = -1, so = -1, sv = -1;
        for (int k = 0; k < 3; ++k) {
            if (!part[k]) continue;
            if (sums[k] > bv) {
                sv = bv; so = bo; bv = sums[k]; bo = k;
            } else if (sums[k] > sv) {
                sv = sums[k]; so = k;
            }
        }
        if (so >= 0 && bv == sv) { no = (signed char)curOwner; nt = 0; }
        else { no = (signed char)bo; nt = bv - (so >= 0 ? sv : 0); }
    }

    void buildForecast(const State& s) {
        for (int t = 0; t < MAXT; ++t)
            for (int i = 0; i < MAXN; ++i) { ar1[t][i] = 0; ar2[t][i] = 0; }
        for (const auto& f : s.fleets) {
            int a = T + f.turns_left - 1;
            if (a < T || a > MT) continue;
            if (f.owner == 1) ar1[a][f.to] += f.troops;
            else if (f.owner == 2) ar2[a][f.to] += f.troops;
        }
        int co[MAXN], ct[MAXN];
        for (int i = 0; i < n; ++i) { co[i] = s.nodes[i].owner; ct[i] = s.nodes[i].troops; }
        for (int t = T; t <= MT; ++t) {
            for (int i = 0; i < n; ++i) { fOwn[t][i] = (signed char)co[i]; fTr[t][i] = ct[i]; }
            for (int i = 0; i < n; ++i) {
                int base = ct[i] + (co[i] ? g[i] : 0);
                signed char no; int nt;
                resolve(co[i], base, ar1[t][i], ar2[t][i], no, nt);
                co[i] = no; ct[i] = nt;
            }
        }
    }

    // combat components for a hypothetical new friendly fleet arriving at turn a
    void preCombat(int i, int a, int& other, int& mine) const {
        int o = fOwn[a][i];
        int base = fTr[a][i] + (o ? g[i] : 0);
        int sums[3] = {0, 0, 0};
        bool part[3] = {false, false, false};
        sums[o] += base; part[o] = true;
        if (ar1[a][i] > 0) { sums[1] += ar1[a][i]; part[1] = true; }
        if (ar2[a][i] > 0) { sums[2] += ar2[a][i]; part[2] = true; }
        other = 0;
        if (part[0]) other = std::max(other, sums[0]);
        if (part[2]) other = std::max(other, sums[2]);
        mine = part[1] ? sums[1] : 0;
    }

    void send(int from, int to, int troops) {
        if (troops <= 0 || troops > avail[from]) return;
        avail[from] -= troops;
        out.push_back({from, to, troops});
    }

    // ---------------------------------------------------------------- defense
    void computeReserve(const State& s) {
        for (int i = 0; i < n; ++i) reserve[i] = 0;
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner != 1) continue;
            int threat = 0;
            for (int j = 0; j < n; ++j) {
                if (s.nodes[j].owner != 2) continue;
                int d = dst[i][j];
                if (d <= P_RESD) {
                    threat = std::max(threat, s.nodes[j].troops + g[j] * d);
                }
            }
            double rr = threat * P_RESERVE;
            reserve[i] = (int)rr;
            if (reserve[i] > s.nodes[i].troops) reserve[i] = s.nodes[i].troops;
        }
    }

    void planDefense(const State& s) {
        int needR[MAXN], firstTurn[MAXN];
        for (int i = 0; i < n; ++i) {
            fallTurn[i] = MT + 1;
            doomed[i] = false;
            needR[i] = 0;
            firstTurn[i] = MT + 1;
            if (s.nodes[i].owner != 1) continue;
            // margin arithmetic assuming the node stays ours; all known waves count
            int tr = s.nodes[i].troops;
            int minMargin = INF, firstNeg = MT + 1;
            for (int t = T; t <= MT; ++t) {
                tr += g[i];
                tr += ar1[t][i];
                tr -= ar2[t][i];
                if (tr < 0 && firstNeg == MT + 1) firstNeg = t;
                if (tr < minMargin) minMargin = tr;
            }
            if (minMargin < 0) {
                needR[i] = 1 - minMargin;
                firstTurn[i] = firstNeg;
                fallTurn[i] = firstNeg;
                doomed[i] = true;
            }
        }
        int order[MAXN];
        for (int i = 0; i < n; ++i) order[i] = i;
        std::sort(order, order + n, [&](int a, int b) {
            return firstTurn[a] != firstTurn[b] ? firstTurn[a] < firstTurn[b] : a < b;
        });
        for (int oi = 0; oi < n; ++oi) {
            int i = order[oi];
            if (needR[i] <= 0) continue;
            int a = firstTurn[i];
            int travel = a - T + 1;
            double rem = (double)(MT - a);
            double nodeVal = (double)g[i] * rem + (double)s.nodes[i].troops;
            int total = 0;
            for (int j = 0; j < n; ++j) {
                if (j == i || s.nodes[j].owner != 1) continue;
                if (needR[j] > 0) continue;      // keep its own defence
                if (dst[j][i] > travel) continue;
                total += avail[j];
            }
            if (total < needR[i]) continue;      // cannot save: evacuate later
            if ((double)needR[i] > nodeVal * P_DEFRATIO + 40.0) continue;
            int src[MAXN];
            for (int j = 0; j < n; ++j) src[j] = j;
            std::sort(src, src + n, [&](int x, int y) {
                int dx = dst[x][i], dy = dst[y][i];
                if (dx != dy) return dx < dy;
                return avail[x] > avail[y];
            });
            int need2 = needR[i];
            for (int k = 0; k < n && need2 > 0; ++k) {
                int j = src[k];
                if (j == i || s.nodes[j].owner != 1) continue;
                if (needR[j] > 0) continue;
                if (dst[j][i] > travel) continue;
                if (avail[j] <= 0) continue;
                int take = std::min(need2, avail[j]);
                send(j, i, take);
                need2 -= take;
            }
            if (need2 <= 0) {
                doomed[i] = false;
                avail[i] = 0;   // do not strip the defended node
            }
        }
    }

    void planEvac(const State& s) {
        for (int i = 0; i < n; ++i) {
            if (s.nodes[i].owner != 1) continue;
            if (!doomed[i]) continue;
            if (avail[i] <= 0) continue;
            // choose a safe own node, preferably far from the enemy
            int best = -1;
            double bestScore = -1e18;
            for (int k = 0; k < n; ++k) {
                if (k == i || s.nodes[k].owner != 1) continue;
                int d = dst[i][k];
                int arr = T + d - 1;
                if (doomed[k] && fallTurn[k] <= arr) continue;
                double sc = (double)dst[k][ehome];
                if (doomed[k]) sc -= 1000.0;
                if (sc > bestScore) { bestScore = sc; best = k; }
            }
            if (best >= 0) send(i, best, avail[i]);
        }
    }

    // ---------------------------------------------------------------- offense
    void assignMissions(const State& s, std::vector<Mission>& ms, std::vector<char>& taken) {
        std::sort(ms.begin(), ms.end(), [](const Mission& x, const Mission& y) {
            return x.score > y.score;
        });
        for (const auto& m : ms) {
            if (taken[m.target]) continue;
            int d = m.arrive - T + 1;
            int total = 0;
            if (m.src >= 0) {
                if (s.nodes[m.src].owner != 1) continue;
                total = avail[m.src];
            } else {
                for (int j = 0; j < n; ++j) {
                    if (s.nodes[j].owner != 1 || dst[j][m.target] != d) continue;
                    total += avail[j];
                }
            }
            int amount = m.send;
            if (total < amount) continue;
            int need = amount;
            if (m.src >= 0) {
                int take = std::min(need, avail[m.src]);
                send(m.src, m.target, take);
                need -= take;
            } else {
                int src[MAXN];
                for (int j = 0; j < n; ++j) src[j] = j;
                std::sort(src, src + n, [&](int x, int y) {
                    return avail[x] > avail[y];
                });
                for (int k = 0; k < n && need > 0; ++k) {
                    int j = src[k];
                    if (s.nodes[j].owner != 1 || dst[j][m.target] != d || avail[j] <= 0) continue;
                    int take = std::min(need, avail[j]);
                    send(j, m.target, take);
                    need -= take;
                }
            }
            taken[m.target] = 1;
        }
    }

    void addMission(std::vector<Mission>& dstM, int i, int a, int src, int req, int total,
                    bool neutral, bool safe, int own, bool last, int react) {
        bool push = false;
        int availTotal = (src >= 0) ? avail[src] : total;
        if (!neutral) {
            push = availTotal >= req + (int)(react * P_REACTFRAC);
        }
        if (!neutral && !safe && !push) return;
        if (availTotal < req) return;
        int amount = req;
        if (push) {
            amount = std::min(availTotal, req + react + 1);
            if (amount < req) amount = req;
        }
        double rem = (double)(MT - a);
        double val = (double)g[i] * rem * (neutral ? P_NEUTRALS : P_ENEMYVAL);
        if (P_POSBONUS > 0.0 && neutral) {
            double p = (double)dst[i][ehome];
            val *= (1.0 + P_POSBONUS * (24.0 - p) / 24.0);
        }
        double denom = std::pow((double)(push ? amount : req) + P_REQBIAS, P_SCOREPOW);
        double score = val / denom;
        score /= (1.0 + P_DECAY * (double)(a - T));
        if (safe) score *= P_SAFEBONUS;
        if (!neutral && last) score += P_LASTBONUS;
        dstM.push_back({i, a, req, amount, own, push ? 1 : 0, src, score});
    }

    void planOffense(const State& s) {
        std::vector<Mission> msn, mse;
        msn.reserve(MAXN * MAXN * 2);
        mse.reserve(MAXN * MAXN * 2);
        int emin[MAXN], guard[MAXN];
        for (int i = 0; i < n; ++i) {
            emin[i] = INF;
            for (int k = 0; k < n; ++k)
                if (s.nodes[k].owner == 2) emin[i] = std::min(emin[i], dst[k][i]);
        }
        for (int i = 0; i < n; ++i) {
            guard[i] = INF;
            for (int k = 0; k < n; ++k) {
                if (k == i) continue;
                if (s.nodes[k].owner == 2) guard[i] = std::min(guard[i], dst[k][i]);
            }
        }
        for (int i = 0; i < n; ++i) {
            if (fOwn[T][i] == 1) continue;
            if (P_SIDE && s.nodes[i].owner == 0) {
                int dm = (s.nodes[i].x - s.nodes[myhome].x) * (s.nodes[i].x - s.nodes[myhome].x) +
                         (s.nodes[i].y - s.nodes[myhome].y) * (s.nodes[i].y - s.nodes[myhome].y);
                int de = (s.nodes[i].x - s.nodes[ehome].x) * (s.nodes[i].x - s.nodes[ehome].x) +
                         (s.nodes[i].y - s.nodes[ehome].y) * (s.nodes[i].y - s.nodes[ehome].y);
                if (dm > de) continue;
            }
            if (s.nodes[i].owner == 2 && T < P_ENEMYSTART) continue;
            if (s.nodes[i].owner == 2 && P_ENEMYMAXD < 99) {
                int best = INF;
                for (int j = 0; j < n; ++j)
                    if (s.nodes[j].owner == 1) best = std::min(best, dst[j][i]);
                if (best > P_ENEMYMAXD) continue;
            }
            bool neutral = (s.nodes[i].owner == 0);
            bool last = false;
            if (!neutral) {
                last = true;
                for (int k = 0; k < n; ++k) if (k != i && s.nodes[k].owner == 2) { last = false; break; }
            }
            for (int a = T + 1; a <= MT; ++a) {
                int d = a - T + 1;
                if (d > P_MAXD) break;
                if (fOwn[a][i] == 1) continue;  // will already be ours
                bool safe = (d < (neutral ? emin[i] : guard[i]));
                if (neutral && !safe) continue;
                int other, mine;
                preCombat(i, a, other, mine);
                if (other <= mine) continue;    // already winning without new troops
                int req = other - mine + 1;
                int total = 0;
                int srcLayer[MAXN], nsrc = 0;
                for (int j = 0; j < n; ++j) {
                    if (s.nodes[j].owner != 1) continue;
                    if (dst[j][i] != d) continue;
                    if (avail[j] > 0) { total += avail[j]; srcLayer[nsrc++] = j; }
                }
                if (total < req) continue;
                int react = 0;
                if (!neutral) {
                    for (int k = 0; k < n; ++k) {
                        if (k == i || s.nodes[k].owner != 2) continue;
                        if (dst[k][i] <= d - 1) react += s.nodes[k].troops;
                    }
                }
                std::vector<Mission>& dstM = neutral ? msn : mse;
                addMission(dstM, i, a, -1, req, total, neutral, safe, s.nodes[i].owner, last, react);
                for (int q = 0; q < nsrc; ++q) {
                    int j = srcLayer[q];
                    if (avail[j] < req) continue;
                    addMission(dstM, i, a, j, req, avail[j], neutral, safe, s.nodes[i].owner, last, react);
                }
            }
        }
        std::vector<char> taken(n, 0);
#if P_STRICTANY
        {
            bool neutralLeft = false;
            for (int i = 0; i < n; ++i) if (s.nodes[i].owner == 0) { neutralLeft = true; break; }
            if (neutralLeft) mse.clear();
        }
#endif
#if P_STRICTNEUTRAL
        {
            bool neutralLeft = false;
            for (int i = 0; i < n; ++i) {
                if (s.nodes[i].owner != 0) continue;
                int dm = (s.nodes[i].x - s.nodes[myhome].x) * (s.nodes[i].x - s.nodes[myhome].x) +
                         (s.nodes[i].y - s.nodes[myhome].y) * (s.nodes[i].y - s.nodes[myhome].y);
                int de = (s.nodes[i].x - s.nodes[ehome].x) * (s.nodes[i].x - s.nodes[ehome].x) +
                         (s.nodes[i].y - s.nodes[ehome].y) * (s.nodes[i].y - s.nodes[ehome].y);
                if (dm <= de) { neutralLeft = true; break; }
            }
            if (neutralLeft) mse.clear();
        }
#endif
        assignMissions(s, msn, taken);
#if P_TWOPHASE
        assignMissions(s, mse, taken);
#else
        {
            std::vector<Mission> all;
            all.reserve(msn.size() + mse.size());
            for (auto& m : msn) all.push_back(m);
            for (auto& m : mse) all.push_back(m);
            assignMissions(s, all, taken);
        }
#endif
    }

    // ------------------------------------------------------------------ flow
    void planFlow(const State& s) {
        if (!P_FLOW) return;
        int pot[MAXN];
        for (int j = 0; j < n; ++j) {
            pot[j] = s.nodes[j].x * s.nodes[j].x + s.nodes[j].y * s.nodes[j].y;
        }
        int order[MAXN];
        for (int j = 0; j < n; ++j) order[j] = j;
        std::sort(order, order + n, [&](int a, int b) { return pot[a] > pot[b]; });
        for (int oi = 0; oi < n; ++oi) {
            int j = order[oi];
            if (s.nodes[j].owner != 1) continue;
            if (doomed[j]) continue;
            if (pot[j] <= P_HUBR2) continue;   // central hubs accumulate
            int amt = (int)((double)avail[j] * P_FLOWFRAC);
            if (amt <= 0) continue;
            if (P_SAVEFLOW) {
                bool nearNeutral = false;
                for (int i = 0; i < n; ++i) {
                    if (s.nodes[i].owner != 0) continue;
                    if (dst[j][i] <= P_SAVEDIST) { nearNeutral = true; break; }
                }
                if (nearNeutral) continue;
            }
            int best = -1, bestPot = pot[j], bestD = INF;
            for (int k = 0; k < n; ++k) {
                if (k == j || s.nodes[k].owner != 1) continue;
                int d = dst[j][k];
                if (d > P_FLOWMAXJUMP) continue;
                if (pot[k] >= bestPot) continue;
                if (doomed[k] && fallTurn[k] <= T + d - 1) continue;
                if (pot[k] < bestPot || (pot[k] == bestPot && d < bestD)) {
                    bestPot = pot[k]; bestD = d; best = k;
                }
            }
            if (best >= 0) send(j, best, amt);
        }
    }

    std::vector<Order> decide(const State& s) {
        init(s);
        buildForecast(s);
        for (int i = 0; i < n; ++i)
            avail[i] = (s.nodes[i].owner == 1) ? s.nodes[i].troops : 0;
        computeReserve(s);
        for (int i = 0; i < n; ++i) {
            avail[i] -= reserve[i];
            if (avail[i] < 0) avail[i] = 0;
        }
        planDefense(s);
        if (P_OFFCAP > 0.0) {
            for (int i = 0; i < n; ++i) {
                if (avail[i] > 0) avail[i] -= (int)((double)avail[i] * P_OFFCAP);
            }
        }
        if (P_HOMEBANK > 0.0) {
            int h = myhome;
            if (s.nodes[h].owner == 1 && avail[h] > 0)
                avail[h] -= (int)((double)avail[h] * P_HOMEBANK);
        }
        planOffense(s);
        planEvac(s);
        planFlow(s);
        return out;
    }
};

Bot g_bot;

}  // namespace

std::vector<Order> decide(const State& s) { return g_bot.decide(s); }
