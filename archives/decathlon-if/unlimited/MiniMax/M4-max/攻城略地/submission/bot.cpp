#include "engine.hpp"
#include <algorithm>
#include <chrono>
#include <cstring>

namespace {

#ifndef BNOE
#define BNOE 0
#endif
#ifndef BAGG
#define BAGG 3.0
#endif
#ifndef EXPFULL
#define EXPFULL 0
#endif
#ifndef CANDMODE
#define CANDMODE 0
#endif
#ifndef TIMECOST
#define TIMECOST 3.0
#endif
#ifndef WINDOW
#define WINDOW 21
#endif
#ifndef GROWTHW
#define GROWTHW 1.5
#endif
#ifndef BEXPO
#define BEXPO 1.0
#endif
#ifndef STREAK
#define STREAK 2
#endif
#ifndef SAVEMODE
#define SAVEMODE 0
#endif
#ifndef SAVEH
#define SAVEH 8
#endif
#ifndef ROUTEMIN
#define ROUTEMIN 1
#endif
#ifndef RACEMARGIN
#define RACEMARGIN 0
#endif
#ifndef EXPOBOOST
#define EXPOBOOST 1.0
#endif
#ifndef OPPDECAY
#define OPPDECAY 0.85f
#endif
#ifndef OPPHIST
#define OPPHIST 0
#endif
#ifndef MINATK
#define MINATK 0
#endif
#ifndef BMARGIN
#define BMARGIN 0.5
#endif
#ifndef STR
#define STR 6
#endif
#ifndef SMARGIN
#define SMARGIN 0.5
#endif
#ifndef SKEEP
#define SKEEP 0.15
#endif
#ifndef SDEF
#define SDEF 0.75
#endif
#ifndef SEXPO
#define SEXPO 1.0
#endif
#ifndef SAGG
#define SAGG 3.0
#endif
#ifndef GROWTHRESP
#define GROWTHRESP 0
#endif
#ifndef ATTACKVERIFY
#define ATTACKVERIFY 0
#endif
#ifndef PRIMODE
#define PRIMODE 0
#endif
#ifndef ADAPTMARGIN
#define ADAPTMARGIN 4
#endif
#ifndef SAGG_AGGR
#define SAGG_AGGR 1.0
#endif
#ifndef SMARGIN_AGGR
#define SMARGIN_AGGR 0.25
#endif
#ifndef MINGARR
#define MINGARR 0
#endif
#ifndef KEEPFRAC
#define KEEPFRAC 0.4
#endif
#ifndef SDEF_AGGR
#define SDEF_AGGR 0.75
#endif
#ifndef STARMODE
#define STARMODE 3
#endif
#ifndef BTR
#define BTR 6
#endif
#ifndef BDEF
#define BDEF 0.75
#endif
#ifndef BKEEP
#define BKEEP 0.15
#endif
#ifndef DEPTH
#define DEPTH 12
#endif
#ifndef OPPAGG
#define OPPAGG 0.5
#endif
#ifndef OPMARG
#define OPMARG 0.25
#endif
#ifndef OPDEF
#define OPDEF 0.5
#endif
#ifndef GDISC
#define GDISC 1.0
#endif

constexpr int MAXN = 24;
constexpr int MAXF = 512;
constexpr int MAXO = 64;

struct FleetS { int troops; int8_t owner, to, tl; };

struct Sim {
    int8_t owner[MAXN];
    int troops[MAXN];
    int nf;
    FleetS f[MAXF];
};

struct Ord { int from, to, troops; };
struct OrderList { int cnt; Ord o[MAXO]; };

int g_n = 0, g_maxTurns = 200, g_turn = 1;
int g_growth[MAXN];
int g_dist[MAXN][MAXN];

inline void addOrders(Sim& s, const OrderList& ol, int who) {
    for (int k = 0; k < ol.cnt; ++k) {
        const Ord& o = ol.o[k];
        if (o.troops <= 0 || s.owner[o.from] != who || o.from == o.to) continue;
        if (s.nf >= MAXF) break;
        s.troops[o.from] -= o.troops;
        s.f[s.nf++] = FleetS{o.troops, (int8_t)who, (int8_t)o.to, (int8_t)g_dist[o.from][o.to]};
    }
}

void stepSim(Sim& s, const OrderList& a, const OrderList& b) {
    addOrders(s, a, 1);
    addOrders(s, b, 2);
    int sum1[MAXN], sum2[MAXN];
    uint8_t any[MAXN];
    for (int i = 0; i < g_n; ++i) {
        if (s.owner[i]) s.troops[i] += g_growth[i];
        sum1[i] = sum2[i] = 0; any[i] = 0;
    }
    int w = 0;
    for (int k = 0; k < s.nf; ++k) {
        FleetS fl = s.f[k];
        if (--fl.tl == 0) {
            if (fl.owner == 1) sum1[fl.to] += fl.troops; else sum2[fl.to] += fl.troops;
            any[fl.to] = 1;
        } else s.f[w++] = fl;
    }
    s.nf = w;
    for (int i = 0; i < g_n; ++i) if (any[i]) {
        const int ow = s.owner[i];
        int sums[3] = {ow == 0 ? s.troops[i] : 0,
                       sum1[i] + (ow == 1 ? s.troops[i] : 0),
                       sum2[i] + (ow == 2 ? s.troops[i] : 0)};
        bool part[3] = {ow == 0, ow == 1 || sum1[i] > 0, ow == 2 || sum2[i] > 0};
        int ord[3], cnt = 0;
        for (int k = 0; k < 3; ++k) if (part[k]) ord[cnt++] = k;
        for (int x = 1; x < cnt; ++x) {
            int v = ord[x], y = x - 1;
            while (y >= 0 && (sums[ord[y]] < sums[v] || (sums[ord[y]] == sums[v] && ord[y] > v))) {
                ord[y + 1] = ord[y]; --y;
            }
            ord[y + 1] = v;
        }
        const int top = sums[ord[0]];
        const int second = cnt > 1 ? sums[ord[1]] : 0;
        if (cnt > 1 && top == second) { s.troops[i] = 0; }
        else { s.owner[i] = (int8_t)ord[0]; s.troops[i] = top - second; }
    }
}

struct Style {
    int noEnemy = 0, noNeutral = 0, noDefend = 0, noRoute = 0;
    int focus = -1;         // force an attack on this node
    int rallyNode = -1;     // override the rally point
    double sendFrac = 1.0;  // share of the surplus that gets moved
    double focusFrac = 1.5; // how much of the computed need to send at the focus node
    int threatR = STR;       // radius of the enemy's projected attack force
    double margin = SMARGIN; // extra fraction of garrison demanded when attacking enemy nodes
    double keep = SKEEP;    // fraction of troops kept when routing to the rally point
    double defFrac = SDEF;  // garrison kept as a fraction of the local enemy threat
    double defFracExposed = SEXPO; // same, for nodes I cannot reinforce in time
    double aggro = SAGG;    // multiple of the enemy's local force required to be beaten
};

void policy(const Sim& s, int who, const Style& st, OrderList& out) {
    out.cnt = 0;
    const int en = 3 - who;
    int avail[MAXN], eSum[MAXN], mSum[MAXN], eT[MAXN], mT[MAXN];
    for (int i = 0; i < g_n; ++i) {
        eSum[i] = mSum[i] = 0; eT[i] = mT[i] = 99;
        avail[i] = s.owner[i] == who ? s.troops[i] : 0;
    }
    for (int k = 0; k < s.nf; ++k) {
        const FleetS& fl = s.f[k];
        if (fl.owner == who) { mSum[fl.to] += fl.troops; if (fl.tl < mT[fl.to]) mT[fl.to] = fl.tl; }
        else { eSum[fl.to] += fl.troops; if (fl.tl < eT[fl.to]) eT[fl.to] = fl.tl; }
    }

    int enD[MAXN], myD[MAXN];
    for (int j = 0; j < g_n; ++j) { enD[j] = 99; myD[j] = 99; }
    for (int i = 0; i < g_n; ++i) {
        if (s.owner[i] == en) { for (int j = 0; j < g_n; ++j) if (g_dist[i][j] < enD[j]) enD[j] = g_dist[i][j]; }
        else if (s.owner[i] == who) { for (int j = 0; j < g_n; ++j) if (g_dist[i][j] < myD[j]) myD[j] = g_dist[i][j]; }
    }

    // static garrison requirement: the force the enemy could project onto each of my nodes.
    // A node I cannot reinforce in time must hold on its own, so it needs the full force.
    int myD2[MAXN];
    for (int j = 0; j < g_n; ++j) {
        myD2[j] = 99;
        if (s.owner[j] != who) continue;
        for (int i = 0; i < g_n; ++i)
            if (i != j && s.owner[i] == who && g_dist[i][j] < myD2[j]) myD2[j] = g_dist[i][j];
    }
    int gneed[MAXN];
    for (int j = 0; j < g_n; ++j) {
        gneed[j] = 0;
        if (s.owner[j] != who) continue;
        int sum = 0;
        for (int e = 0; e < g_n; ++e) if (s.owner[e] == en) {
            const int d = g_dist[e][j];
            if (d > st.threatR) continue;
            const int rt = GROWTHRESP ? std::max(d, myD2[j]) : d;
            const int f = s.troops[e] + (g_growth[e] - g_growth[j]) * rt;
            if (f > 0) sum += f;
        }
        const double f = (myD2[j] > enD[j]) ? st.defFracExposed : st.defFrac;
        gneed[j] = (int)(sum * f);
        if (gneed[j] < g_growth[j] * MINGARR) gneed[j] = g_growth[j] * MINGARR;
    }
    int surplus[MAXN];
    for (int i = 0; i < g_n; ++i) surplus[i] = avail[i] > gneed[i] ? avail[i] - gneed[i] : 0;

    struct Tg { int j, base, grow, deadline, kind; double score; };
    Tg tg[MAXN];
    int nt = 0;
    const int rem = g_maxTurns - g_turn + 1;

    for (int j = 0; j < g_n; ++j) {
        const int ow = s.owner[j];
        Tg t; t.j = j; t.grow = 0; t.deadline = 99;
        if (ow == who) {
            if (st.noDefend || eSum[j] <= 0) continue;
            const int def = eSum[j] - mSum[j] - (s.troops[j] + g_growth[j] * eT[j]) + 1;
            if (def <= 0) continue;
            t.base = def; t.kind = 2; t.deadline = eT[j];
        } else if (ow == 0) {
            if (st.noNeutral) continue;
            t.base = s.troops[j] + eSum[j] - mSum[j] + 1; t.kind = 0;
        } else {
            if (st.noEnemy) continue;
            int reinf = 0;
            for (int e = 0; e < g_n; ++e) if (e != j && s.owner[e] == en && g_dist[e][j] <= myD[j] + 2)
                reinf += s.troops[e];
            t.base = (int)(s.troops[j] * (1.0 + st.margin)) + (int)(reinf * st.aggro) + eSum[j] - mSum[j] + 1;
            t.grow = g_growth[j]; t.kind = 1;
        }
        const int* pool = (t.kind == 2 || (EXPFULL && t.kind == 0)) ? avail : surplus;
        int dmin = 99;
        for (int i = 0; i < g_n; ++i) if (i != j && pool[i] > 0 && g_dist[i][j] < dmin) dmin = g_dist[i][j];
        if (dmin > 98) continue;
        if (t.kind == 0 && enD[j] <= dmin + RACEMARGIN) continue;
        int R = rem - dmin; if (R < 0) R = 0;
        double profit;
        if (t.kind == 0) profit = g_growth[j] * R - (t.base - 1);
        else if (t.kind == 1) profit = 2.0 * g_growth[j] * R;
        else profit = 2.0 * g_growth[j] * (rem - t.deadline) + s.troops[j];
        if (profit <= 0) continue;
        const double need = t.base + t.grow * dmin;
        t.score = profit / (need + TIMECOST * dmin);
        tg[nt++] = t;
    }
    for (int x = 1; x < nt; ++x) {
        Tg v = tg[x]; int y = x - 1;
        while (y >= 0 && tg[y].score < v.score) { tg[y + 1] = tg[y]; --y; }
        tg[y + 1] = v;
    }

    // best upcoming objective: position the spare troops next to it
    int starJ = -1; double starScore = -1;
    for (int q = 0; q < nt; ++q) if (tg[q].kind != 2 && tg[q].score > starScore) {
        starScore = tg[q].score; starJ = tg[q].j; }

    for (int q = 0; q < nt; ++q) {
        const Tg& t = tg[q];
        const int j = t.j;
        const bool useRes = (t.kind == 2 || (EXPFULL && t.kind == 0));
        const int* pool = useRes ? avail : surplus;
        // smallest radius whose force covers the need: keeps the waves together
        int bucket[22];
        for (int d = 0; d <= 21; ++d) bucket[d] = 0;
        for (int i = 0; i < g_n; ++i) if (i != j && pool[i] > 0) {
            const int d = g_dist[i][j];
            if (d <= 21) bucket[d] += pool[i];
        }
        int bestR = -1, sum = 0, d0 = 99;
        for (int d = 1; d <= 21; ++d) if (bucket[d] > 0) { d0 = d; break; }
        const int Rmax = std::min(t.deadline, 21);
        const int Rmin = (t.kind == 2) ? 1 : d0;
        for (int R = 1; R <= Rmax; ++R) {
            sum += bucket[R];
            if (R < Rmin) continue;
            if (sum >= t.base + t.grow * R) { bestR = R; break; }
        }
        if (bestR < 0) continue;
        if (t.kind != 2 && bestR > d0 + WINDOW) continue;
        if (t.kind == 1 && t.base + t.grow * bestR < MINATK) continue;
        int committed = 0;
        for (int R = 1; R <= bestR && committed < t.base + t.grow * bestR; ++R) {
            for (int i = 0; i < g_n; ++i) if (i != j && pool[i] > 0 && g_dist[i][j] == R) {
                const int need = t.base + t.grow * bestR - committed;
                const int amt = std::min(pool[i], need);
                if (amt <= 0) continue;
                if (out.cnt < MAXO) out.o[out.cnt++] = Ord{i, j, amt};
                avail[i] -= amt;
                surplus[i] = std::max(0, surplus[i] - amt);
                committed += amt;
            }
        }
    }

    if (st.focus >= 0 && s.owner[st.focus] != who) {
        const int j = st.focus;
        int dmin = 99;
        for (int i = 0; i < g_n; ++i) if (surplus[i] > 0 && g_dist[i][j] < dmin) dmin = g_dist[i][j];
        if (dmin < 99) {
            const bool isEn = (s.owner[j] == en);
            int base = s.troops[j] + eSum[j] - mSum[j] + 1;
            if (isEn) base += (int)(s.troops[j] * st.margin);
            int want = (int)((base + (isEn ? g_growth[j] * dmin : 0)) * st.focusFrac);
            while (want > 0) {
                int bi = -1, bd = 99;
                for (int i = 0; i < g_n; ++i) if (surplus[i] > 0 && g_dist[i][j] < bd) { bd = g_dist[i][j]; bi = i; }
                if (bi < 0) break;
                const int amt = std::min(surplus[bi], want);
                if (out.cnt < MAXO) out.o[out.cnt++] = Ord{bi, j, amt};
                avail[bi] -= amt; surplus[bi] -= amt; want -= amt;
            }
        }
    }

    if (!st.noRoute) {
        // 1) feed the nodes whose garrison requirement is not met, most valuable first
        struct Dst { int j; double prio; };
        Dst dst[MAXN]; int nd = 0;
        for (int j = 0; j < g_n; ++j) {
            if (s.owner[j] != who) continue;
            const int shortf = gneed[j] - avail[j] - mSum[j];
            if (shortf <= 0) continue;
            dst[nd].j = j;
            const double val = 2.0 * g_growth[j] * rem + 1.0;
            dst[nd].prio = (PRIMODE == 0) ? val / (shortf + 1.0)
                          : (PRIMODE == 1) ? val
                          : val / std::sqrt((double)(shortf + 1));
            if (EXPOBOOST && myD2[j] > enD[j]) dst[nd].prio *= EXPOBOOST;
            ++nd;
        }
        for (int x = 1; x < nd; ++x) {
            Dst v = dst[x]; int y = x - 1;
            while (y >= 0 && dst[y].prio < v.prio) { dst[y + 1] = dst[y]; --y; }
            dst[y + 1] = v;
        }
        for (int q = 0; q < nd; ++q) {
            const int j = dst[q].j;
            int want = gneed[j] - avail[j] - mSum[j];
            for (int i = 0; i < g_n && want > 0; ++i) if (surplus[i] > 0 && i != j) {
                const int amt = std::min(surplus[i], want);
                if (out.cnt < MAXO) out.o[out.cnt++] = Ord{i, j, amt};
                avail[i] -= amt; surplus[i] -= amt; want -= amt;
            }
        }
        // 2) rally the rest toward the front
        if (STARMODE == 3 || starJ < 0) {
            starJ = -1; int bd = 99;
            for (int i = 0; i < g_n; ++i) if (s.owner[i] == en)
                for (int k = 0; k < g_n; ++k) if (s.owner[k] == who && g_dist[k][i] < bd) { bd = g_dist[k][i]; starJ = i; }
        }
        if (starJ >= 0) {
            int rally = -1, bd = 99;
            for (int i = 0; i < g_n; ++i) if (s.owner[i] == who && g_dist[i][starJ] < bd) { bd = g_dist[i][starJ]; rally = i; }
            if (st.rallyNode >= 0 && s.owner[st.rallyNode] == who) { rally = st.rallyNode; bd = g_dist[rally][starJ]; }
            if (rally >= 0) for (int i = 0; i < g_n; ++i) if (s.owner[i] == who && surplus[i] >= ROUTEMIN && i != rally) {
                if (g_dist[i][starJ] <= bd) continue;
                int amt = (int)(surplus[i] * (1.0 - st.keep) * st.sendFrac);
                const int cap = (int)(avail[i] * (1.0 - KEEPFRAC));
                if (amt > cap) amt = cap;
                if (amt <= 0) continue;
                if (out.cnt < MAXO) out.o[out.cnt++] = Ord{i, rally, amt};
                avail[i] -= amt; surplus[i] -= amt;
            }
        }
    }
}


Style g_styleDefault;
Style g_styleOpp;
constexpr int NUMODELS = 3;
Style g_oppStyles[NUMODELS];

// ------------------------------------------------------- learned opponent model
// The opponent is a fixed program, so its behaviour can be tracked: for every
// node we remember where it last sent its troops and which fraction it moved.
struct OppModel {
    float hist[MAXN][MAXN];   // decayed troops the opponent moved from i to j
    float frac[MAXN];         // decayed share of its troops it moves from i
    int prevTroops[MAXN];
    int prevOwner[MAXN];
    float dest[MAXN];         // decayed troops received per destination
    float sendFrac = 0.7f;
    int rally = -1;
    bool valid = false;
};
OppModel g_opp;

void updateOppModel(const State& s) {
    const int n = (int)s.nodes.size();
    int sentTo[MAXN][MAXN];
    for (int i = 0; i < MAXN; ++i) {
        g_opp.frac[i] *= OPPDECAY;
        for (int j = 0; j < MAXN; ++j) { g_opp.hist[i][j] *= OPPDECAY; sentTo[i][j] = 0; }
        g_opp.dest[i] *= 0.6f;
    }
    for (const auto& f : s.fleets) {
        if (f.owner != 2 || f.from < 0 || f.from >= n || f.to < 0 || f.to >= n) continue;
        const int d = g_dist[f.from][f.to];
        if (f.turns_left == d - 1) sentTo[f.from][f.to] += f.troops;   // launched last turn
    }
    int totalSent = 0, totalAvail = 0;
    for (int i = 0; i < n; ++i) {
        if (s.nodes[i].owner != 2 || !g_opp.valid || g_opp.prevOwner[i] != 2) continue;
        int sent = 0;
        for (int j = 0; j < n; ++j) if (sentTo[i][j] > 0) {
            sent += sentTo[i][j];
            g_opp.hist[i][j] += (float)sentTo[i][j];
            g_opp.dest[j] += (float)sentTo[i][j];
        }
        if (sent > 0) {
            const int before = s.nodes[i].troops + sent - s.nodes[i].growth;
            if (before > 0) g_opp.frac[i] += (float)sent / (float)before;
            totalSent += sent; totalAvail += before;
        }
    }
    if (totalAvail > 0) {
        const float f = (float)totalSent / (float)totalAvail;
        g_opp.sendFrac = 0.7f * g_opp.sendFrac + 0.3f * f;
    }
    int best = -1; float bv = 0;
    for (int i = 0; i < n; ++i) if (s.nodes[i].owner == 2 && g_opp.dest[i] > bv) { bv = g_opp.dest[i]; best = i; }
    g_opp.rally = best;
    for (int i = 0; i < n; ++i) {
        g_opp.prevTroops[i] = s.nodes[i].troops;
        g_opp.prevOwner[i] = s.nodes[i].owner;
    }
    g_opp.valid = true;
}

// predicted orders for the opponent: its tracked habit where it has one, the
// heuristic policy elsewhere
void oppPredict(const Sim& s, OrderList& out) {
    Style st = g_styleOpp;
    if (g_opp.valid && g_opp.rally >= 0) { st.rallyNode = g_opp.rally; st.sendFrac = g_opp.sendFrac; }
    policy(s, 2, st, out);
    if (!g_opp.valid || !OPPHIST) return;
    OrderList res;
    res.cnt = 0;
    int used[MAXN];
    for (int i = 0; i < MAXN; ++i) used[i] = 0;
    // keep the policy's strikes (targets outside its own territory)
    for (int k = 0; k < out.cnt; ++k) {
        const Ord& o = out.o[k];
        if (s.owner[o.to] != 2 && res.cnt < MAXO) {
            res.o[res.cnt++] = o;
            used[o.from] += o.troops;
        }
    }
    // a node under attack answers with the policy, not with its routine
    int threat[MAXN];
    for (int i = 0; i < MAXN; ++i) threat[i] = 0;
    for (int k = 0; k < s.nf; ++k) if (s.f[k].owner == 1) threat[s.f[k].to] += s.f[k].troops;

    // its habitual transfers between its own nodes come from the tracked history
    for (int i = 0; i < g_n; ++i) if (s.owner[i] == 2) {
        const int left = s.troops[i] - used[i];
        if (left <= 0) continue;
        float tot = 0;
        for (int j = 0; j < g_n; ++j) if (s.owner[j] == 2 && j != i) tot += g_opp.hist[i][j];
        if (tot > 0.5f && threat[i] == 0) {
            const float f = std::min(1.0f, g_opp.frac[i] * (1.0f - OPPDECAY));
            for (int j = 0; j < g_n; ++j) if (s.owner[j] == 2 && j != i && g_opp.hist[i][j] > 0.01f) {
                const int amt = (int)(left * f * g_opp.hist[i][j] / tot);
                if (amt > 0 && res.cnt < MAXO) res.o[res.cnt++] = Ord{i, j, amt};
            }
        } else {
            for (int k = 0; k < out.cnt; ++k) if (out.o[k].from == i && s.owner[out.o[k].to] == 2 && res.cnt < MAXO)
                res.o[res.cnt++] = out.o[k];
        }
    }
    out = res;
}

// ---------------------------------------------------------------- evaluation
inline bool gameOver(const Sim& s, int& res) {
    bool a1 = false, a2 = false;
    for (int i = 0; i < g_n; ++i) { if (s.owner[i] == 1) a1 = true; else if (s.owner[i] == 2) a2 = true; }
    for (int k = 0; k < s.nf; ++k) { if (s.f[k].owner == 1) a1 = true; else a2 = true; }
    if (!a1 && !a2) { res = 3; return true; }
    if (!a1) { res = 2; return true; }
    if (!a2) { res = 1; return true; }
    return false;
}

// value of the position for player `who`
double evaluate(const Sim& s, int who) {
    long long my = 0, en = 0;
    int mg = 0, eg = 0;
    const int eno = 3 - who;
    for (int i = 0; i < g_n; ++i) {
        if (s.owner[i] == who) { my += s.troops[i]; mg += g_growth[i]; }
        else if (s.owner[i] == eno) { en += s.troops[i]; eg += g_growth[i]; }
    }
    for (int k = 0; k < s.nf; ++k) { if (s.f[k].owner == who) my += s.f[k].troops; else en += s.f[k].troops; }
    if (my == 0 && en == 0) return 0;
    if (en == 0) return 1e6 + (double)my;
    if (my == 0) return -1e6 - (double)en;
    const int R = g_maxTurns - g_turn + 1;
    return (double)(my - en) + (double)(mg - eg) * R * GDISC;
}

OrderList g_tmpA, g_tmpB, g_empty;

// resolve every fleet still in transit (no new orders) so the evaluation sees
// the outcome of attacks instead of counting the troops as safe
int settleFleets(Sim& s, int startTurn) {
    int t = 0;
    for (; t < 24 && s.nf > 0; ++t) {
        if (startTurn + t > g_maxTurns) break;
        g_turn = startTurn + t;
        stepSim(s, g_empty, g_empty);
    }
    return t;
}

double rollout(Sim s, int who, int startTurn, int depth, int model) {
    const int eno = 3 - who;
    for (int t = 0; t < depth; ++t) {
        if (startTurn + t > g_maxTurns) break;
        g_turn = startTurn + t;
        policy(s, who, g_styleDefault, g_tmpA);
        if (model == 0) oppPredict(s, g_tmpB);
        else policy(s, eno, g_oppStyles[model], g_tmpB);
        if (who == 1) stepSim(s, g_tmpA, g_tmpB); else stepSim(s, g_tmpB, g_tmpA);
        int res;
        if (gameOver(s, res)) {
            if (res == 3) return 0;
            return (res == who) ? 1e6 : -1e6;
        }
    }
    const int endTurn = startTurn + depth;
    const int used = settleFleets(s, endTurn);
    g_turn = std::min(endTurn + used, g_maxTurns + 1);
    int res;
    if (gameOver(s, res)) {
        if (res == 3) return 0;
        return (res == who) ? 1e6 : -1e6;
    }
    return evaluate(s, who);
}

constexpr int MAXC = 48;

void genCandidates(const Sim& s, int who, OrderList* cands, int& nc) {
    nc = 0;
    Style st = g_styleDefault;
    policy(s, who, st, cands[nc++]);
    if (CANDMODE & 1) {
        static const double dfs[] = {0.25, 0.75, 1.0};
        for (double df : dfs) { Style t = st; t.defFrac = df; policy(s, who, t, cands[nc++]); }
    }
    if (CANDMODE & 2) { Style t = st; t.keep = 1.0; policy(s, who, t, cands[nc++]); }
    if (CANDMODE & 4) { Style t = st; t.noEnemy = 1; policy(s, who, t, cands[nc++]); }
    if (CANDMODE & 8) { Style t = st; t.aggro = 0.5; policy(s, who, t, cands[nc++]); }
    if (CANDMODE & 16) cands[nc++].cnt = 0;
    if (CANDMODE & 128) { Style t = st; t.noNeutral = 1; policy(s, who, t, cands[nc++]); }
    if (CANDMODE & 256) { Style t = st; t.aggro = 3.0; policy(s, who, t, cands[nc++]); }
    if (CANDMODE & 4096) { Style t = st; t.noEnemy = 0; policy(s, who, t, cands[nc++]); }
    if (CANDMODE & 8192) { Style t = st; t.noEnemy = 0; t.aggro = 3.0; policy(s, who, t, cands[nc++]); }
    if (CANDMODE & 16384) for (int j = 0; j < g_n; ++j) if (s.owner[j] == who) {
        Style t = st; t.rallyNode = j; policy(s, who, t, cands[nc++]);
    }
    if (CANDMODE & 512) { Style t = st; t.threatR = 8; policy(s, who, t, cands[nc++]); }
    if (CANDMODE & 1024) { Style t = st; t.margin = 0.6; policy(s, who, t, cands[nc++]); }
    if (CANDMODE & 2048) { Style t = st; t.keep = 0.5; policy(s, who, t, cands[nc++]); }
    if (CANDMODE & 32) for (int j = 0; j < g_n; ++j) if (s.owner[j] == 3 - who) {
        Style f = st; f.focus = j; policy(s, who, f, cands[nc++]);
    }
    if (CANDMODE & 64) for (int j = 0; j < g_n; ++j) if (s.owner[j] == 0) {
        Style f = st; f.focus = j; policy(s, who, f, cands[nc++]);
    }
}

// pick the move for `who`: 1-ply over candidate move sets, each scored by a
// rollout of both sides playing the heuristic policy
int searchMove(const Sim& sim, int who, int turn, int depth, double budgetMs,
               std::chrono::steady_clock::time_point t0, OrderList* out) {
    g_empty.cnt = 0;
    OrderList cands[MAXC];
    int nc = 0;
    genCandidates(sim, who, cands, nc);
    if (nc <= 1) { *out = cands[0]; return 0; }
    OrderList opp[NUMODELS];
    for (int m = 0; m < NUMODELS; ++m) {
        if (m == 0) oppPredict(sim, opp[m]);
        else policy(sim, 3 - who, g_oppStyles[m], opp[m]);
    }
    int best = 0;
    double bestV = -1e18;
    for (int c = 0; c < nc; ++c) {
        double v = 0;
        for (int m = 0; m < NUMODELS; ++m) {
            Sim t = sim;
            if (who == 1) stepSim(t, cands[c], opp[m]); else stepSim(t, opp[m], cands[c]);
            v += rollout(t, who, turn + 1, depth, m);
        }
        v /= NUMODELS;
        if (v > bestV) { bestV = v; best = c; }
        if (budgetMs > 0) {
            const double el = std::chrono::duration<double, std::milli>(
                std::chrono::steady_clock::now() - t0).count();
            if (el > budgetMs) break;
        }
    }
    *out = cands[best];
    return best;
}

} // namespace

std::vector<Order> decide(const State& s) {
    const auto t0 = std::chrono::steady_clock::now();
    const int n = (int)s.nodes.size();
    if (g_n != n) {
        g_n = n;
        for (int i = 0; i < n; ++i) for (int j = 0; j < n; ++j)
            g_dist[i][j] = distance(s.nodes[i].x, s.nodes[i].y, s.nodes[j].x, s.nodes[j].y);
    }
    for (int i = 0; i < n; ++i) g_growth[i] = s.nodes[i].growth;
    g_maxTurns = s.max_turns;
    g_turn = s.turn;

    Sim sim;
    for (int i = 0; i < n; ++i) { sim.owner[i] = (int8_t)s.nodes[i].owner; sim.troops[i] = s.nodes[i].troops; }
    sim.nf = 0;
    for (const auto& fl : s.fleets) {
        if (sim.nf >= MAXF) break;
        sim.f[sim.nf++] = FleetS{fl.troops, (int8_t)fl.owner, (int8_t)fl.to, (int8_t)fl.turns_left};
    }

    updateOppModel(s);
    g_styleDefault.noEnemy = BNOE;
    g_styleOpp = g_styleDefault;
    g_styleOpp.noEnemy = 0;
    g_styleOpp.aggro = OPPAGG;
    g_styleOpp.margin = OPMARG;
    g_styleOpp.defFrac = OPDEF;
    g_oppStyles[0] = g_styleOpp;
    g_oppStyles[1] = g_styleDefault; g_oppStyles[1].aggro = 0.5; g_oppStyles[1].defFrac = 0.3;
    g_oppStyles[2] = g_styleDefault; g_oppStyles[2].aggro = 3.0; g_oppStyles[2].defFrac = 1.0;

    // attack harder when clearly ahead in production
    int myG = 0, enG = 0;
    for (int i = 0; i < n; ++i) {
        if (sim.owner[i] == 1) myG += g_growth[i];
        else if (sim.owner[i] == 2) enG += g_growth[i];
    }
    g_styleDefault.aggro = (myG > enG + ADAPTMARGIN) ? SAGG_AGGR : SAGG;
    g_styleDefault.margin = (myG > enG + ADAPTMARGIN) ? SMARGIN_AGGR : SMARGIN;
    if (myG > enG + ADAPTMARGIN) g_styleDefault.defFrac = SDEF_AGGR;

    OrderList ol;
#ifdef NOSEARCH
    policy(sim, 1, g_styleDefault, ol);
#else
    searchMove(sim, 1, s.turn, DEPTH, 25.0, t0, &ol);
#endif
    g_turn = s.turn;

    std::vector<Order> res;
    res.reserve(ol.cnt);
    for (int k = 0; k < ol.cnt; ++k) res.push_back(Order{ol.o[k].from, ol.o[k].to, ol.o[k].troops});
    return res;
}
