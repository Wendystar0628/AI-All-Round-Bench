// Siege bot v4: exact node timelines + pooled strikes + local-strength hold test.
#include "engine.hpp"
#include <vector>
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <cmath>
#include <chrono>
using namespace std;

namespace {

const int MAXN = 24;
const int INF = 1000000000;
const int HT = 56;

#ifndef P_GAMMA
#define P_GAMMA 1.5
#endif
#ifndef P_WIN
#define P_WIN 8
#endif
#ifndef P_RHODEF
#define P_RHODEF 0.25
#endif
#ifndef P_OPEN_DELTA
#define P_OPEN_DELTA 1
#endif
#ifndef P_WMAX
#define P_WMAX 6
#endif
#ifndef P_UPSIZE
#define P_UPSIZE 1
#endif
#ifndef P_HOLD
#define P_HOLD 1
#endif
#ifndef P_FUNNEL
#define P_FUNNEL 1
#endif
#ifndef P_STACKLOCK
#define P_STACKLOCK 150
#endif
#ifndef P_RELAY
#define P_RELAY 8
#endif
#ifndef P_RESERVE
#define P_RESERVE 0
#endif
#ifndef P_EVAC
#define P_EVAC 0
#endif
#ifndef P_SEARCH
#define P_SEARCH 0
#endif
#ifndef P_ALPHA
#define P_ALPHA 0.7
#endif
#ifndef P_BASEBONUS
#define P_BASEBONUS 0.0
#endif
#ifndef P_MIRROR
#define P_MIRROR 0
#endif
#ifndef P_FRONT_D
#define P_FRONT_D 0
#endif
#ifndef P_MINMD
#define P_MINMD 0
#endif
#ifndef P_RES_ON
#define P_RES_ON 1
#endif
#ifndef P_RES_W
#define P_RES_W 10
#endif
#ifndef P_RES_GAMMA
#define P_RES_GAMMA 0.8
#endif
#ifndef P_RES_FRAC
#define P_RES_FRAC 1.0
#endif
#ifndef P_HOLDE
#define P_HOLDE 0
#endif
#ifndef P_RAID_X
#define P_RAID_X 0
#endif
#ifndef P_RES_GAMMA_A
#define P_RES_GAMMA_A 0.5
#endif
#ifndef P_RES_W_A
#define P_RES_W_A 6
#endif
#ifndef P_AGG_HUBEX
#define P_AGG_HUBEX 0
#endif
#ifndef P_AGG_MODE
#define P_AGG_MODE 2
#endif
#ifndef P_AGG_G
#define P_AGG_G 1.4
#endif
#ifndef P_AGG_GC
#define P_AGG_GC 4
#endif
#ifndef P_AGG_T
#define P_AGG_T 1.8
#endif
#ifndef P_MULTI
#define P_MULTI 2
#endif
#ifndef P_OPEN_RULE
#define P_OPEN_RULE 0
#endif
#ifndef P_OPEN_C
#define P_OPEN_C 4
#endif
#ifndef P_OPEN_K
#define P_OPEN_K 26
#endif
#ifndef P_OPEN_KEEP
#define P_OPEN_KEEP 0
#endif
#ifndef P_RATIO_C
#define P_RATIO_C 200
#endif
#ifndef P_RATIO_A
#define P_RATIO_A 0.02
#endif
#ifndef P_LATE_R
#define P_LATE_R 0
#endif
#ifndef P_LATE_F
#define P_LATE_F 1.0
#endif
#ifndef P_LATE_F2
#define P_LATE_F2 1.0
#endif
#ifndef P_TLIMIT
#define P_TLIMIT 28.0
#endif
#ifndef P_POCKET_TH
#define P_POCKET_TH 0.0
#endif
#ifndef P_POCKET_TAU
#define P_POCKET_TAU 6
#endif
#ifndef P_RECAP_W
#define P_RECAP_W 0
#endif
#ifndef P_RECAP_RHO
#define P_RECAP_RHO 0.0
#endif
#ifndef P_RECAP_B
#define P_RECAP_B 3.0
#endif
#ifndef P_GLATE_T
#define P_GLATE_T 1000
#endif
#ifndef P_GLATE
#define P_GLATE 1.5
#endif
#ifndef P_HUBSUM
#define P_HUBSUM 0.25
#endif
#ifndef P_HUBMD
#define P_HUBMD 20.0
#endif
#ifndef P_INFL_B
#define P_INFL_B 0.15
#endif
#ifndef P_INFL_C
#define P_INFL_C 8
#endif

int N, MAXT;
std::chrono::steady_clock::time_point T0;
inline double elapsedMs() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - T0).count(); }
int GRW[MAXN], DD[MAXN][MAXN];

struct Arr { int idx, owner, troops; };

int TURN, R;
int INFL = 0;
int OWN[MAXN], TRP[MAXN];
vector<Arr> ARR[MAXN];
int TLown[MAXN][HT + 1], TLtr[MAXN][HT + 1];
int AV[MAXN], USED[MAXN];

struct SimOut {
    int owner, troops;
    int firstLoss;
    long long value;
};

inline int sgn(int owner) { return owner == 1 ? 1 : (owner == 2 ? -1 : 0); }

SimOut simNode(int j, int startOwner, int startTroops, const Arr* extra, int nExtra, int tEnd) {
    static Arr ev[1024];
    int E = 0;
    const vector<Arr>& base = ARR[j];
    int bi = 0, bn = (int)base.size();
    Arr ex[80];
    int ne = min(nExtra, 80);
    for (int i = 0; i < ne; i++) ex[i] = extra[i];
    for (int i = 1; i < ne; i++) {
        Arr t = ex[i]; int k = i - 1;
        while (k >= 0 && ex[k].idx > t.idx) { ex[k + 1] = ex[k]; k--; }
        ex[k + 1] = t;
    }
    int ei = 0;
    while ((bi < bn || ei < ne) && E < 1000) {
        if (ei >= ne || (bi < bn && base[bi].idx <= ex[ei].idx)) ev[E++] = base[bi++];
        else ev[E++] = ex[ei++];
    }
    int owner = startOwner, troops = startTroops;
    int cur = 0;
    int firstLoss = INF;
    int g = GRW[j];
    int k = 0;
    while (k < E) {
        int idx = ev[k].idx;
        if (idx > tEnd) break;
        if (owner != 0) troops += g * (idx - cur);
        cur = idx;
        int sums[3] = {0, 0, 0};
        bool part[3] = {false, false, false};
        sums[owner] = troops; part[owner] = true;
        while (k < E && ev[k].idx == idx) {
            int tr = ev[k].troops;
            if (INFL && ev[k].owner == 2) tr = (int)(tr * (1.0 + P_INFL_B)) + P_INFL_C;
            sums[ev[k].owner] += tr; part[ev[k].owner] = true; k++;
        }
        int o1 = -1, o2 = -1;
        for (int o = 0; o < 3; o++) if (part[o]) {
            if (o1 < 0 || sums[o] > sums[o1]) { o2 = o1; o1 = o; }
            else if (o2 < 0 || sums[o] > sums[o2]) { o2 = o; }
        }
        int top = sums[o1], second = o2 >= 0 ? sums[o2] : 0;
        bool tie = (o2 >= 0 && top == second);
        if (!tie) owner = o1;
        troops = tie ? 0 : top - second;
        if (startOwner == 1 && owner != 1 && firstLoss == INF) firstLoss = idx;
    }
    if (owner != 0) troops += g * (tEnd - cur);
    SimOut o;
    o.owner = owner; o.troops = troops; o.firstLoss = firstLoss;
    o.value = (long long)sgn(owner) * troops;
    return o;
}

// per-step trajectory of node j under extra arrivals (state after settlement m, m=0..tEnd)
void simTraj(int j, const Arr* extra, int nExtra, int tEnd, int* ownO, int* trO) {
    static int sumsAt[HT + 12][3];
    static bool partAt[HT + 12][3];
    static bool hasAt[HT + 12];
    for (int m = 0; m <= tEnd; m++) { hasAt[m] = false; sumsAt[m][0] = sumsAt[m][1] = sumsAt[m][2] = 0; partAt[m][0] = partAt[m][1] = partAt[m][2] = false; }
    for (auto& a : ARR[j]) if (a.idx <= tEnd) { hasAt[a.idx] = true; sumsAt[a.idx][a.owner] += a.troops; partAt[a.idx][a.owner] = true; }
    for (int q = 0; q < nExtra; q++) if (extra[q].idx <= tEnd) { int m = extra[q].idx; hasAt[m] = true; sumsAt[m][extra[q].owner] += extra[q].troops; partAt[m][extra[q].owner] = true; }
    int owner = OWN[j], troops = TRP[j];
    ownO[0] = owner; trO[0] = troops;
    for (int m = 1; m <= tEnd; m++) {
        if (owner != 0) troops += GRW[j];
        if (hasAt[m]) {
            int sums[3] = {sumsAt[m][0], sumsAt[m][1], sumsAt[m][2]};
            bool part[3] = {partAt[m][0], partAt[m][1], partAt[m][2]};
            sums[owner] += troops; part[owner] = true;
            int o1 = -1, o2 = -1;
            for (int o = 0; o < 3; o++) if (part[o]) {
                if (o1 < 0 || sums[o] > sums[o1]) { o2 = o1; o1 = o; }
                else if (o2 < 0 || sums[o] > sums[o2]) { o2 = o; }
            }
            int top = sums[o1], second = o2 >= 0 ? sums[o2] : 0;
            bool tie = (o2 >= 0 && top == second);
            if (!tie) owner = o1;
            troops = tie ? 0 : top - second;
        }
        ownO[m] = owner; trO[m] = troops;
    }
}

void buildTL(int i) {
    int owner = OWN[i], troops = TRP[i];
    const vector<Arr>& base = ARR[i];
    size_t bi = 0;
    TLown[i][0] = owner; TLtr[i][0] = troops;
    for (int m = 1; m <= HT; m++) {
        if (owner != 0) troops += GRW[i];
        int sums[3] = {0, 0, 0};
        bool part[3] = {false, false, false};
        bool any = false;
        while (bi < base.size() && base[bi].idx < m) bi++;
        size_t bj = bi;
        while (bj < base.size() && base[bj].idx == m) {
            if (!any) { sums[owner] = troops; part[owner] = true; any = true; }
            sums[base[bj].owner] += base[bj].troops; part[base[bj].owner] = true; bj++;
        }
        if (any) {
            int o1 = -1, o2 = -1;
            for (int o = 0; o < 3; o++) if (part[o]) {
                if (o1 < 0 || sums[o] > sums[o1]) { o2 = o1; o1 = o; }
                else if (o2 < 0 || sums[o] > sums[o2]) { o2 = o; }
            }
            int top = sums[o1], second = o2 >= 0 ? sums[o2] : 0;
            bool tie = (o2 >= 0 && top == second);
            if (!tie) owner = o1;
            troops = tie ? 0 : top - second;
        }
        TLown[i][m] = owner; TLtr[i][m] = troops;
    }
}

// enemy troops that could be launched from their nodes to reach j at settlement tau
int enemyCap(int j, int tau) {
    int sum = 0;
    for (int k = 0; k < N; k++) {
        if (k == j) continue;
        int m = tau - DD[k][j];
        if (m < 0) continue;
        if (m > HT) m = HT;
        if (TLown[k][m] == 2) sum += TLtr[k][m];
    }
    return sum;
}
// my troops that can respond (launched after seeing the enemy launch) to reach j at tau
int myCap(int j, int tau) {
    int sum = 0;
    for (int k = 0; k < N; k++) {
        if (k == j) continue;
        int m = tau - DD[k][j];
        if (m < 1) continue;
        if (m > HT) m = HT;
        if (TLown[k][m] == 1) {
            int v = TLtr[k][m] - USED[k];
            if (v > 0) sum += v;
        }
    }
    return sum;
}

struct Send { int from, to, troops; };
struct Plan {
    bool ok = false;
    vector<Send> sends;
    int X = 0;
    long long dv = 0;
    double ratio = 0;
    int w = 0;
};

// pre-arrival reinforcement potential of the enemy toward node j (they see our fleets, launch later)
int reinforcePot(int j, int a) {
    int sum = 0;
    for (int k = 0; k < N; k++) {
        if (k == j) continue;
        int m = a - DD[k][j];
        if (m < 1) continue;
        if (m > HT) m = HT;
        if (TLown[k][m] == 2) sum += TLtr[k][m];
    }
    return sum;
}

int EXSRC[80];
double CUR_RHO = P_RHODEF;
double BASE_RHO = P_RHODEF;
int PREVOWN[2][MAXN];
int LOSTT[2][MAXN];
bool HAVEPREV[2] = {false, false};
int DBGP = 0;

// does the plan win node j (offense) / keep node j (defense)?
bool success(int j, const Arr* ex, int ne, bool defense) {
    if (defense) {
        SimOut o = simNode(j, OWN[j], TRP[j], ex, ne, R);
        return o.firstLoss == INF && o.owner == 1;
    }
    Arr tmp[82];
    int n2 = ne;
    for (int q = 0; q < ne; q++) tmp[q] = ex[q];
    if (OWN[j] == 2 && ne > 0) {
        int alast = 0;
        for (int q = 0; q < ne; q++) alast = max(alast, ex[q].idx);
        int pd = (int)(CUR_RHO * reinforcePot(j, alast));
        if (pd > 0) tmp[n2++] = {alast, 2, pd};
    }
    SimOut o = simNode(j, OWN[j], TRP[j], tmp, n2, R);
    return o.owner == 1;
}

// hold test: after capturing, can I keep j against the enemy's local potential? returns deficit (0 = ok)
int holdDeficit(int j, const Arr* ex, int ne) {
    int alast = 0;
    for (int q = 0; q < ne; q++) alast = max(alast, ex[q].idx);
    if (alast >= R) return 0;
    int tmax = min(min(R, alast + P_WIN), HT);
    int ownT[HT + 12], trT[HT + 12];
    simTraj(j, ex, ne, tmax, ownT, trT);
    int worst = 0;
    for (int tau = alast + 1; tau <= tmax; tau++) {
        int E = enemyCap(j, tau);
        if (E <= 0) continue;
        int G = ownT[tau] == 1 ? trT[tau] : 0;
        int M = G + myCap(j, tau);
        int need = (int)(((TURN >= P_GLATE_T) ? P_GLATE : P_GAMMA) * E) - M;
        if (need > worst) worst = need;
    }
    return worst;
}

int minEnemyDist(int j) {
    int de = 1000;
    for (int i = 0; i < N; i++) if (OWN[i] == 2) de = min(de, DD[i][j]);
    return de;
}

Plan buildPlan(int j, int w, bool defense) {
    Plan pl;
    int src[MAXN], ns = 0;
    for (int i = 0; i < N; i++) if (i != j && OWN[i] == 1 && AV[i] > 0 && DD[i][j] + w <= R) src[ns++] = i;
    if (!ns) return pl;
    sort(src, src + ns, [&](int a, int b) { return DD[a][j] < DD[b][j]; });
    Arr ex[80]; int ne = 0;
    for (int q = 0; q < ns; q++) { EXSRC[ne] = src[q]; ex[ne++] = {DD[src[q]][j] + w, 1, AV[src[q]]}; }
    if (!success(j, ex, ne, defense)) {
#ifdef DBG
        if (DBGP && w == 0) { int tot = 0; for (int q = 0; q < ne; q++) tot += ex[q].troops; fprintf(stderr, "  tgt %d own%d tr%d g%d: infeasible (totAV=%d, ns=%d, ARR=%d)\n", j, OWN[j], TRP[j], GRW[j], tot, ns, (int)ARR[j].size()); }
#endif
        return pl;
    }
    ne = 0;
    vector<Send> sends;
    int X = 0;
    for (int q = 0; q < ns; q++) {
        int i = src[q];
        int idx = DD[i][j] + w;
        ex[ne] = {idx, 1, AV[i]};
        if (success(j, ex, ne + 1, defense)) {
            int lo = 0, hi = AV[i];
            while (lo < hi) {
                int mid = (lo + hi) / 2;
                ex[ne] = {idx, 1, mid};
                if (success(j, ex, ne + 1, defense)) hi = mid; else lo = mid + 1;
            }
            int x = lo;
            if (x > 0) { ex[ne] = {idx, 1, x}; ne++; sends.push_back({i, j, x}); X += x; }
            break;
        } else {
            ne++;
            sends.push_back({i, j, AV[i]}); X += AV[i];
        }
    }
    if (sends.empty()) return pl;
    // hold test / upsizing (offense only)
    if (!defense && P_HOLD && !(OWN[j] == 2 && !P_HOLDE)) {
        if (TURN == 1) {
            int alast = 0;
            for (int q = 0; q < ne; q++) alast = max(alast, ex[q].idx);
            int de = minEnemyDist(j);
            if (OWN[j] == 0 && de - alast < P_OPEN_DELTA) return pl;
        } else {
            int deficit = holdDeficit(j, ex, ne);
            if (deficit > 0) {
                if (!P_UPSIZE) return pl;
                // add troops from sources with spare AV (nearest first)
                for (int it = 0; it < 3 && deficit > 0; it++) {
                    int added = 0;
                    for (int q = 0; q < ns && deficit - added > 0; q++) {
                        int i = src[q];
                        int used = 0;
                        for (auto& s : sends) if (s.from == i) used += s.troops;
                        int spare = AV[i] - used;
                        if (spare <= 0) continue;
                        int x = min(spare, deficit - added);
                        bool found = false;
                        for (auto& s : sends) if (s.from == i) { s.troops += x; found = true; break; }
                        if (!found) sends.push_back({i, j, x});
                        added += x; X += x;
                    }
                    if (added == 0) break;
                    ne = 0;
                    for (auto& s : sends) ex[ne++] = {DD[s.from][j] + w, 1, s.troops};
                    deficit = holdDeficit(j, ex, ne);
                }
                if (deficit > 0) {
#ifdef DBG
                    if (DBGP && w == 0) fprintf(stderr, "  tgt %d own%d tr%d g%d: HOLD FAIL deficit=%d X=%d\n", j, OWN[j], TRP[j], GRW[j], deficit, X);
#endif
                    return pl;
                }
            }
        }
    }
    ne = 0;
    for (auto& s : sends) ex[ne++] = {DD[s.from][j] + w, 1, s.troops};
    SimOut with = simNode(j, OWN[j], TRP[j], ex, ne, R);
    SimOut without = simNode(j, OWN[j], TRP[j], nullptr, 0, R);
    long long arrivedX = 0;
    for (int q = 0; q < ne; q++) if (ex[q].idx <= R) arrivedX += ex[q].troops;
    pl.ok = true; pl.sends = sends; pl.X = X; pl.w = w;
    pl.dv = with.value - without.value - arrivedX;
    {
        int alast2 = 0;
        for (int q = 0; q < ne; q++) alast2 = max(alast2, ex[q].idx);
        pl.ratio = (double)pl.dv / ((X + P_RATIO_C) * (1.0 + P_RATIO_A * alast2));
    }
    return pl;
}

void commit(const Plan& pl, vector<Order>& out) {
    for (auto& s : pl.sends) {
        AV[s.from] -= s.troops;
        USED[s.from] += s.troops;
        ARR[s.to].push_back({DD[s.from][s.to], 1, s.troops});
        sort(ARR[s.to].begin(), ARR[s.to].end(), [](const Arr& a, const Arr& b) { return a.idx < b.idx; });
        buildTL(s.to);
        out.push_back({s.from, s.to, s.troops});
    }
}


int SPLIT = 0;
int HUBS[2] = {-1, -1};
int SIDE = 0;
int chooseHub() {
    int& HUB = HUBS[SIDE];
    double bestScore = 1e18; int best = -1;
    double curScore = 1e18;
    for (int i = 0; i < N; i++) {
        if (OWN[i] != 1) continue;
        SimOut b = simNode(i, 1, TRP[i], nullptr, 0, R);
        if (b.firstLoss != INF) continue;
        double sc = 0;
        for (int k = 0; k < N; k++) if (OWN[k] == 1) sc += (GRW[k] + 1) * DD[i][k] * P_HUBSUM;
        int de = minEnemyDist(i);
        sc += de * P_HUBMD;
        if (de < P_MINMD) sc += (P_MINMD - de) * 1000.0;
        if (i == HUB) curScore = sc;
        if (sc < bestScore) { bestScore = sc; best = i; }
    }
    if (best < 0) return -1;
    if (HUB >= 0 && OWN[HUB] == 1 && curScore < 1e17 && (bestScore > curScore * 0.85 || TRP[HUB] > P_STACKLOCK)) return HUB;
    HUB = best;
    return HUB;
}

void funnel(vector<Order>& out) {
    int h = chooseHub();
    if (h < 0) return;
    bool pocket[MAXN];
    for (int i = 0; i < N; i++) pocket[i] = false;
    pocket[h] = true;
    if (P_MULTI > 0) {
        int md[MAXN], mdmin = 1000;
        for (int i = 0; i < N; i++) if (OWN[i] == 1) { md[i] = minEnemyDist(i); mdmin = min(mdmin, md[i]); }
        for (int i = 0; i < N; i++) if (OWN[i] == 1 && md[i] <= mdmin + P_MULTI - 1) pocket[i] = true;
    }
    if (P_POCKET_TH > 0) {
        int E[MAXN], mx = 0;
        for (int i = 0; i < N; i++) if (OWN[i] == 1) { E[i] = enemyCap(i, P_POCKET_TAU); mx = max(mx, E[i]); }
        if (mx > 0) for (int i = 0; i < N; i++) if (OWN[i] == 1 && E[i] >= P_POCKET_TH * mx) pocket[i] = true;
    }
    for (int i = 0; i < N; i++) {
        if (OWN[i] != 1 || pocket[i]) continue;
        int amt = AV[i] - P_RESERVE;
        if (P_FRONT_D > 0 && minEnemyDist(i) <= P_FRONT_D) continue;
        if (amt <= 0) continue;
        int dst = h;
        if (P_MULTI > 0) {
            int bd = 1000;
            for (int k = 0; k < N; k++) if (pocket[k] && DD[i][k] < bd) { bd = DD[i][k]; dst = k; }
        }
        int dest = dst;
        if (DD[i][dst] > P_RELAY) {
            int bestk = -1;
            for (int k = 0; k < N; k++) {
                if (k == i || k == dst || OWN[k] != 1 || DD[k][dst] >= DD[i][dst] || DD[i][k] >= DD[i][dst]) continue;
                if (bestk < 0 || DD[i][k] + DD[k][dst] < DD[i][bestk] + DD[bestk][dst]) bestk = k;
            }
            if (bestk >= 0 && DD[i][bestk] + DD[bestk][dst] <= DD[i][dst] + 3) dest = bestk;
        }
        out.push_back({i, dest, amt});
        AV[i] -= amt; USED[i] += amt;
    }
}

// opening rule fitted to reproduce a strong reference opening (turn 1, single home node)
bool openingRule(const State& s, vector<Order>& out) {
    int home = -1;
    for (int i = 0; i < N; i++) if (s.nodes[i].owner == 1) { if (home >= 0) return false; home = i; }
    if (home < 0) return false;
    int enemy = -1;
    for (int i = 0; i < N; i++) if (s.nodes[i].owner == 2) { if (enemy >= 0) return false; enemy = i; }
    if (enemy < 0) return false;
    struct C { int j; double sc; int cost; };
    vector<C> cs;
    for (int j = 0; j < N; j++) {
        if (s.nodes[j].owner != 0) continue;
        int dm = DD[home][j], de = DD[enemy][j];
        if (de - dm < P_OPEN_C) continue;
        double sc = (double)GRW[j] * (P_OPEN_K - dm) / (s.nodes[j].troops + 3);
        cs.push_back({j, sc, s.nodes[j].troops + 1});
    }
    sort(cs.begin(), cs.end(), [](const C& a, const C& b) { return a.sc > b.sc; });
    int rem = s.nodes[home].troops - P_OPEN_KEEP;
    for (auto& c : cs) {
        if (c.cost <= rem) { out.push_back({home, c.j, c.cost}); rem -= c.cost; }
    }
    return true;
}

void plan(const State& s, vector<Order>& out, int side) {
    SIDE = side;
#if P_OPEN_RULE
    if (s.turn == 1 && openingRule(s, out)) { SPLIT = (int)out.size(); return; }
#endif
    TURN = s.turn; R = MAXT - TURN + 1;
    if (R < 1) return;
    BASE_RHO = (R <= P_LATE_R) ? P_RHODEF * P_LATE_F2 : P_RHODEF;
    CUR_RHO = BASE_RHO;
    for (int i = 0; i < N; i++) {
        OWN[i] = s.nodes[i].owner; TRP[i] = s.nodes[i].troops;
        ARR[i].clear(); USED[i] = 0;
    }
    if (!HAVEPREV[side]) { for (int i = 0; i < N; i++) { PREVOWN[side][i] = OWN[i]; LOSTT[side][i] = -1000; } HAVEPREV[side] = true; }
    for (int i = 0; i < N; i++) {
        if (PREVOWN[side][i] == 1 && OWN[i] == 2) LOSTT[side][i] = TURN;
        PREVOWN[side][i] = OWN[i];
    }
    for (auto& f : s.fleets) ARR[f.to].push_back({f.turns_left, f.owner, f.troops});
    for (int i = 0; i < N; i++)
        sort(ARR[i].begin(), ARR[i].end(), [](const Arr& a, const Arr& b) { return a.idx < b.idx; });
    for (int i = 0; i < N; i++) buildTL(i);
    for (int i = 0; i < N; i++) {
        AV[i] = 0;
        if (OWN[i] != 1) continue;
        SimOut base = simNode(i, 1, TRP[i], nullptr, 0, R);
        if (base.firstLoss != INF) continue;
        int lo = 0, hi = TRP[i];
        INFL = 1;
        while (lo < hi) {
            int mid = (lo + hi + 1) / 2;
            SimOut o = simNode(i, 1, TRP[i] - mid, nullptr, 0, R);
            if (o.firstLoss == INF) lo = mid; else hi = mid - 1;
        }
        INFL = 0;
        AV[i] = lo;
    }
    bool aggressive = false;
    {
        double gm = 0, go = 0, tm = 0, to = 0;
        for (int i = 0; i < N; i++) {
            if (OWN[i] == 1) { gm += GRW[i]; tm += TRP[i]; }
            else if (OWN[i] == 2) { go += GRW[i]; to += TRP[i]; }
        }
        for (auto& f : s.fleets) { if (f.owner == 1) tm += f.troops; else to += f.troops; }
        if (P_AGG_MODE == 1) aggressive = true;
        else if (P_AGG_MODE == 2) aggressive = (gm > P_AGG_G * go + P_AGG_GC) || (tm > P_AGG_T * to && gm >= go);
    }
#if P_RES_ON
    // adaptive reserve: keep enough at nodes that the enemy's local pooled capacity could snipe
    for (int i = 0; i < N; i++) {
        if (OWN[i] != 1 || AV[i] <= 0) continue;
        if (aggressive && P_AGG_HUBEX && i == HUBS[SIDE]) continue;
        int need = 0;
        double rgam = aggressive ? P_RES_GAMMA_A : P_RES_GAMMA;
        if (R <= P_LATE_R) rgam *= P_LATE_F;
        int rwin = aggressive ? P_RES_W_A : P_RES_W;
        for (int tau = 1; tau <= rwin && tau <= R; tau++) {
            int E = enemyCap(i, tau);
            if (E <= 0) continue;
            int M = myCap(i, tau) + GRW[i] * tau;
            int k = (int)(rgam * E) - M;
            if (k > need) need = k;
        }
        if (need > TRP[i]) need = (int)(TRP[i] * P_RES_FRAC);
        if (need > 0) AV[i] = max(0, min(AV[i], TRP[i] - need));
    }
#endif
    // defense: reinforce nodes that would fall
    for (int pass = 0; pass < 2; pass++) {
        for (int j = 0; j < N; j++) {
            if (OWN[j] != 1) continue;
            SimOut base = simNode(j, 1, TRP[j], nullptr, 0, R);
            if (base.firstLoss == INF) continue;
            int saveAv = AV[j]; AV[j] = 0;
            Plan pl = buildPlan(j, 0, true);
            AV[j] = saveAv;
            if (pl.ok && pl.dv > 0) commit(pl, out);
        }
    }
#if P_EVAC
    // doomed nodes: their troops are free to use (they die in place otherwise)
    for (int j = 0; j < N; j++) {
        if (OWN[j] != 1) continue;
        SimOut base = simNode(j, 1, TRP[j], nullptr, 0, R);
        if (base.firstLoss == INF) continue;
        // can the node still be saved by what has been committed? (ARR includes committed reinforcements)
        AV[j] = max(0, TRP[j] - USED[j]);
    }
#endif
    // offense / expansion
    for (int round = 0; round < 30; round++) {
        if (elapsedMs() > P_TLIMIT) break;
        Plan best; best.ratio = -1e18; bool have = false;
        for (int j = 0; j < N; j++) {
            if (OWN[j] == 1) continue;
            bool recap = (P_RECAP_W > 0 && OWN[j] == 2 && TURN - LOSTT[SIDE][j] <= P_RECAP_W);
            CUR_RHO = recap ? BASE_RHO * P_RECAP_RHO : BASE_RHO;
            Plan cand = buildPlan(j, 0, false);
            if (recap && cand.ok) cand.ratio *= P_RECAP_B;
#if P_RAID_X > 0
            if (OWN[j] == 2 && !cand.ok) {
                CUR_RHO = 0.0;
                Plan rp = buildPlan(j, 0, false);
                CUR_RHO = BASE_RHO;
                if (rp.ok && rp.X <= P_RAID_X) cand = rp;
            }
#endif
            bool hasEnemyArr = false;
            for (auto& a : ARR[j]) if (a.owner != 1) { hasEnemyArr = true; break; }
            if (hasEnemyArr) {
                for (int w = 1; w <= P_WMAX; w++) {
                    Plan pw = buildPlan(j, w, false);
                    if (pw.ok && (!cand.ok || pw.ratio > cand.ratio)) cand = pw;
                }
            }
            if (!cand.ok || cand.dv <= 0) continue;
            if (cand.w != 0) continue;
            if (!have || cand.ratio > best.ratio) { best = cand; have = true; }
        }
        if (!have) break;
        commit(best, out);
    }
    SPLIT = (int)out.size();
    if (P_FUNNEL) funnel(out);
}


// ---------------- compact state for rollouts ----------------
struct Flt { int owner, troops, to, left; };
struct PState {
    int turn = 1;
    int own[MAXN], trp[MAXN];
    vector<Flt> fl;
};

void stepState(PState& s, const vector<Order>& a, const vector<Order>& b) {
    for (int side = 0; side < 2; side++) {
        const vector<Order>& os = side == 0 ? a : b;
        int owner = side + 1;
        for (size_t i = 0; i < os.size() && i < 1000; i++) {
            const Order& o = os[i];
            if (o.from < 0 || o.from >= N || o.to < 0 || o.to >= N) continue;
            if (s.own[o.from] != owner || o.from == o.to || o.troops <= 0 || o.troops > s.trp[o.from]) continue;
            s.trp[o.from] -= o.troops;
            s.fl.push_back({owner, o.troops, o.to, DD[o.from][o.to]});
        }
    }
    for (int i = 0; i < N; i++) if (s.own[i]) s.trp[i] += GRW[i];
    int sums[MAXN][3];
    bool any[MAXN];
    for (int i = 0; i < N; i++) any[i] = false;
    size_t w = 0;
    for (size_t i = 0; i < s.fl.size(); i++) {
        Flt f = s.fl[i];
        f.left--;
        if (f.left == 0) {
            if (!any[f.to]) {
                any[f.to] = true;
                sums[f.to][0] = sums[f.to][1] = sums[f.to][2] = 0;
                sums[f.to][s.own[f.to]] = s.trp[f.to];
            }
            sums[f.to][f.owner] += f.troops;
        } else {
            s.fl[w++] = f;
        }
    }
    s.fl.resize(w);
    for (int i = 0; i < N; i++) if (any[i]) {
        int o1 = -1, o2 = -1;
        for (int o = 0; o < 3; o++) {
            bool p = (o == s.own[i]) || sums[i][o] > 0;
            if (!p) continue;
            if (o1 < 0 || sums[i][o] > sums[i][o1]) { o2 = o1; o1 = o; }
            else if (o2 < 0 || sums[i][o] > sums[i][o2]) { o2 = o; }
        }
        int top = sums[i][o1], second = o2 >= 0 ? sums[i][o2] : 0;
        bool tie = (o2 >= 0 && top == second);
        if (!tie) s.own[i] = o1;
        s.trp[i] = tie ? 0 : top - second;
    }
    s.turn++;
}

int resultState(const PState& s) {
    bool alive[3] = {false, false, false};
    long long total[3] = {0, 0, 0};
    for (int i = 0; i < N; i++) { alive[s.own[i]] = true; total[s.own[i]] += s.trp[i]; }
    for (auto& f : s.fl) { alive[f.owner] = true; total[f.owner] += f.troops; }
    if (!alive[1] && !alive[2]) return 3;
    if (!alive[1]) return 2;
    if (!alive[2]) return 1;
    if (s.turn <= MAXT) return 0;
    return total[1] == total[2] ? 3 : (total[1] > total[2] ? 1 : 2);
}

#ifndef P_GW
#define P_GW 0.9
#endif
#ifndef P_GCAP
#define P_GCAP 200
#endif
double evalState(const PState& s) {
    int r = resultState(s);
    if (r == 1) return 1e7;
    if (r == 2) return -1e7;
    if (r == 3) return 0;
    double tm = 0, to = 0, gm = 0, go = 0;
    for (int i = 0; i < N; i++) {
        if (s.own[i] == 1) { tm += s.trp[i]; gm += GRW[i]; }
        else if (s.own[i] == 2) { to += s.trp[i]; go += GRW[i]; }
    }
    for (auto& f : s.fl) { if (f.owner == 1) tm += f.troops; else to += f.troops; }
    int remaining = MAXT - s.turn + 1;
    if (remaining < 0) remaining = 0;
    if (remaining > P_GCAP) remaining = P_GCAP;
    return (tm - to) + P_GW * remaining * (gm - go);
}

#ifndef P_HORIZON
#define P_HORIZON 24
#endif
double rollout(const PState& S, const vector<Order>& a, const vector<Order>& b, int H) {
    static const vector<Order> none;
    PState X = S;
    stepState(X, a, b);
    for (int t = 1; t < H; t++) {
        if (resultState(X) != 0) break;
        stepState(X, none, none);
    }
    return evalState(X);
}

// group strike orders (indices [0,split)) by target
void groupByTarget(const vector<Order>& o, int split, vector<vector<int>>& groups) {
    groups.clear();
    int tg[MAXN]; for (int i = 0; i < MAXN; i++) tg[i] = -1;
    for (int i = 0; i < split; i++) {
        int t = o[i].to;
        if (tg[t] < 0) { tg[t] = (int)groups.size(); groups.emplace_back(); }
        groups[tg[t]].push_back(i);
    }
}

}  // namespace

vector<Order> decide(const State& s) {
    T0 = std::chrono::steady_clock::now();
    static bool init = false;
    if (!init) {
        init = true;
        N = (int)s.nodes.size(); MAXT = s.max_turns;
        for (int i = 0; i < N; i++) {
            GRW[i] = s.nodes[i].growth;
            for (int j = 0; j < N; j++) DD[i][j] = s.dist[i][j];
        }
    }
    vector<Order> out;
#ifdef DBG
    DBGP = 1;
#endif
    // my greedy plan
    plan(s, out, 0);
    int mySplit = SPLIT;
#if !P_SEARCH
    return out;
#else
    if (s.turn >= MAXT) return out;
    // enemy predicted plan (mirror)
    State F = s;
    for (auto& n : F.nodes) n.owner = n.owner == 0 ? 0 : 3 - n.owner;
    for (auto& f : F.fleets) f.owner = 3 - f.owner;
    vector<Order> en;
    plan(F, en, 1);
    int enSplit = SPLIT;
    // compact state
    PState S;
    S.turn = s.turn;
    for (int i = 0; i < N; i++) { S.own[i] = s.nodes[i].owner; S.trp[i] = s.nodes[i].troops; }
    for (auto& f : s.fleets) S.fl.push_back({f.owner, f.troops, f.to, f.turns_left});
    // my candidates
    vector<vector<Order>> mc;
    vector<vector<int>> mg;
    groupByTarget(out, mySplit, mg);
    mc.push_back(out);                                                  // 0: full plan
    {   vector<Order> o(out.begin(), out.begin() + mySplit); mc.push_back(o); }   // strikes only (no funnel)
    {   vector<Order> o(out.begin() + mySplit, out.end()); mc.push_back(o); }     // funnel only
    for (size_t g = 0; g < mg.size() && g < 8; g++) {
        vector<Order> o;
        for (int i = 0; i < (int)out.size(); i++) {
            bool skip = false;
            for (int k : mg[g]) if (k == i) skip = true;
            if (!skip) o.push_back(out[i]);
        }
        mc.push_back(o);
    }
    // enemy candidates
    vector<vector<Order>> ec;
    vector<vector<int>> eg;
    groupByTarget(en, enSplit, eg);
    ec.push_back(en);
    {   vector<Order> o(en.begin() + enSplit, en.end()); ec.push_back(o); }       // funnel only
    for (size_t g = 0; g < eg.size() && g < 8; g++) {
        vector<Order> o;
        for (int k : eg[g]) o.push_back(en[k]);
        for (int i = enSplit; i < (int)en.size(); i++) o.push_back(en[i]);
        ec.push_back(o);
    }
    int bi = 0; double bs = -1e18;
    for (size_t i = 0; i < mc.size(); i++) {
        double mn = 1e18, sum = 0;
        for (size_t k = 0; k < ec.size(); k++) {
            double v = rollout(S, mc[i], ec[k], P_HORIZON);
            mn = min(mn, v); sum += v;
        }
        double sc = P_ALPHA * mn + (1.0 - P_ALPHA) * sum / ec.size();
        if (i == 0) sc += P_BASEBONUS;
        if (sc > bs) { bs = sc; bi = (int)i; }
    }
#ifdef DBG
    fprintf(stderr, "T%d: cands me=%zu en=%zu pick=%d score=%.1f\n", s.turn, mc.size(), ec.size(), bi, bs);
#endif
    return mc[bi];
#endif
}
