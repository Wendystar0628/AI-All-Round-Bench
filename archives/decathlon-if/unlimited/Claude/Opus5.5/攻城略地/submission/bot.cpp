#include "engine.hpp"
#include <algorithm>
#include <cmath>
#include <cstring>
#include <vector>
using namespace std;

#ifdef BOT_DEBUG
#include <cstdio>
#include <cstdlib>
#define DBG(...) fprintf(stderr, __VA_ARGS__)
static int dbgY = getenv("DBGY") ? atoi(getenv("DBGY")) : -1;
#else
#define DBG(...) ((void)0)
static const int dbgY = -1;
#endif
namespace {

struct Params {
    double alpha = 1.0;    // weight of my reinforcement potential (lagged)
    double beta = 0.5;     // weight of enemy potential (sum over enemy nodes)
    double respW = 1.0;    // weight of enemy response when attacking enemy-involved targets
    int TP = 22;           // threat horizon
    int W = 10;            // extra arrival steps considered beyond earliest
    double mu = 0.3;       // weight of committed troops in score denominator
    double xcap = 1.0;
    int hold = 12;
    double ownBonus = 3.0;
    double enemyMult = 2.0;
    int logi = 1;
    int iters = 40;
    double gainMargin = 0.0;
    int needyDist = 8;
    double betaCap = 0;
    double betaMax = 0;   // if >0: EP = betaMax*max + betaRest*(sum-max)
    double betaRest = 0.5;
    int hubMaxD = 99;
    int logSlack = 3;
    int farFirst = 0;
    int behindTurn = 999;
    double behindRespW = 0.5;
    double t1Keep = 1.0;
    double betaLate = 0.5;
    int betaT0 = 0, betaT1 = 0;
    int hubAfter = 999;
    double beta1 = 0;
    int persist = 1;
    double persistFrac = 0.75;
    double persistFracN = 0.75;
    int logiMode = 1;
    int persistHold = 0;
    int persistAll = 0;
    int persistSafe = 0;
    double persistTol = 0;
    int aheadTurn = 999;
    double aheadMargin = 0;
    int aheadNeutral = 99;
    double aheadBeta = 0;
    int aheadHub = 0;
    double needyBeta = 0;
    double maxPayback = 45;
    double compact = 0.3;
    int nowCover = 0;
    int wNear = 5;
    double betaNear = 0.7;
    int wMid = 0;
    double betaMid = 0.6;     // weight of the largest single enemy source (if > beta)   // if >0, enemy-potential discount capped at this many troops
};
Params P;

constexpr int MAXN = 24, HM = 64;
int N, D[MAXN][MAXN], G[MAXN];
int R, H;
int own0[MAXN], tr0[MAXN];
int arr[MAXN][HM + 2][3];
int dep[MAXN][HM + 2];
struct TL { int ow[HM + 2]; int tr[HM + 2]; };
TL tl[MAXN];
int av[MAXN][HM + 2];
bool anyEnemy, aheadMode;
long long projD;
double respNow, betaNow;
int logiNow;
vector<Order> orders;

inline void resolve(int& o, int& t, int a1, int a2) {
    int s[3] = {0, 0, 0};
    bool p[3] = {false, false, false};
    s[o] = t; p[o] = true;
    if (a1) { s[1] += a1; p[1] = true; }
    if (a2) { s[2] += a2; p[2] = true; }
    int best = -1, sec = -1;
    for (int q = 0; q < 3; q++) if (p[q]) {
        if (best < 0 || s[q] > s[best]) { sec = best; best = q; }
        else if (sec < 0 || s[q] > s[sec]) sec = q;
    }
    if (sec >= 0 && s[best] == s[sec]) t = 0;
    else { o = best; t = s[best] - (sec >= 0 ? s[sec] : 0); }
}

void simNode(int i, int h, TL& out) {
    int o = own0[i], t = tr0[i];
    out.ow[0] = o; out.tr[0] = t;
    for (int k = 1; k <= h; k++) {
        t -= dep[i][k - 1];
        if (t < 0) t = 0;
        if (o) t += G[i];
        int a1 = arr[i][k][1], a2 = arr[i][k][2];
        if (a1 | a2) resolve(o, t, a1, a2);
        out.ow[k] = o; out.tr[k] = t;
    }
}
inline void recompute(int i) { simNode(i, H, tl[i]); }

// minimal x (<=cap) arriving at step T so node i is mine on all steps T..holdTo; -1 if impossible
int needAt(int i, int T, int cap, int holdTo) {
    TL t2;
    auto ok = [&](int x) {
        arr[i][T][1] += x;
        simNode(i, holdTo, t2);
        arr[i][T][1] -= x;
        for (int k = T; k <= holdTo; k++) if (t2.ow[k] != 1) return false;
        return true;
    };
    if (cap < 0 || !ok(cap)) return -1;
    if (ok(0)) return 0;
    int lo = 0, hi = cap;
    while (hi - lo > 1) {
        int m = (lo + hi) / 2;
        if (ok(m)) hi = m; else lo = m;
    }
    return hi;
}

int ord[MAXN][MAXN];   // other nodes sorted by distance
double EX[MAXN][HM + 2]; // window-based external margin (<=0), excludes own garrison
bool turnOne;

inline double troopsAt(int m, int s) {
    // troops of node m available to launch at step s (post planned departures)
    if (tl[m].ow[s] == 2) {
        if (turnOne && own0[m] == 2) return tr0[m] * P.t1Keep + (tl[m].tr[s] - tr0[m]);
        return tl[m].tr[s];
    }
    if (tl[m].ow[s] == 1) return max(0, tl[m].tr[s] - dep[m][s]);
    return 0;
}

// min over strike windows w of (alpha*M(w-1) - beta*E(w)); M = my troops within w-1 (minus sub), E = enemy within w
double extMargin(int x, int t, double sub) {
    if (!anyEnemy) return 0;
    double M = 0, E = 0, Emax = 0, best = 0;
    int k = 0, n1 = N - 1;
    while (k < n1) {
        int d = D[x][ord[x][k]];
        if (d > t) break;
        int s = t - d;
        double addM = 0; bool anyE = false;
        int k2 = k;
        while (k2 < n1 && D[x][ord[x][k2]] == d) {
            int m = ord[x][k2];
            if (tl[m].ow[s] == 2) { double c = troopsAt(m, s); E += c; Emax = max(Emax, c); anyE = true; }
            else if (tl[m].ow[s] == 1) addM += troopsAt(m, s);
            k2++;
        }
        if (anyE) {
            double bw = (d <= P.wNear) ? P.betaNear : (d <= P.wMid ? P.betaMid : betaNow);
            double v = P.alpha * max(0.0, M - sub) - bw * E - max(0.0, P.beta1 - bw) * Emax;
            if (v < best) best = v;
        }
        M += addM;
        k = k2;
    }
    return best;
}

void computeEX() {
    for (int x = 0; x < N; x++)
        for (int t = 0; t <= H; t++) EX[x][t] = extMargin(x, t, 0);
}

void computeAv(int m) {
    // av[m][s]: troops that can additionally depart at offset s
    static int sufPost[HM + 2];
    static bool sufOwn[HM + 2];
    int h = H;
    sufPost[h] = tl[m].tr[h];
    sufOwn[h] = tl[m].ow[h] == 1;
    for (int s = h - 1; s >= 0; s--) {
        sufPost[s] = min(sufPost[s + 1], tl[m].tr[s] - dep[m][s]);
        sufOwn[s] = sufOwn[s + 1] && tl[m].ow[s] == 1;
    }
    for (int s = 0; s < h; s++) {
        if (!sufOwn[s]) { av[m][s] = 0; continue; }
        double b = 1e18;
        if (anyEnemy) {
            int lim = min(h, s + P.TP);
            for (int t = s + 1; t <= lim; t++) b = min(b, tl[m].tr[t] + EX[m][t]);
        }
        double a = min<double>(sufPost[s], b);
        av[m][s] = max(0, (int)floor(a));
    }
    av[m][h] = 0;
}
void computeAllAv() { for (int m = 0; m < N; m++) computeAv(m); }

void commitLaunch(int from, int to, int s, int x) {
    if (x <= 0) return;
    if (s == 0) orders.push_back({from, to, x});
    dep[from][s] += x;
    int k = s + D[from][to];
    if (k <= HM) arr[to][k][1] += x;
}

struct Pend { int src, dst, launchTurn, amount, arriveTurn, pid; };
vector<Pend> pend;
int nextPid = 0, curTurn = 0;

bool ownedRange(int y, int a, int b) {
    for (int k = a; k <= b; k++) if (tl[y].ow[k] != 1) return false;
    return true;
}

// re-commit future parts of plans made on earlier turns
void persistPlans() {
    vector<Pend> keep;
    vector<int> pids;
    for (auto& q : pend) if (q.launchTurn >= curTurn && find(pids.begin(), pids.end(), q.pid) == pids.end()) pids.push_back(q.pid);
    for (int pid : pids) {
        vector<Pend> parts;
        for (auto& q : pend) if (q.pid == pid && q.launchTurn >= curTurn) parts.push_back(q);
        bool ok = true;
        for (auto& q : parts) {
            int s = q.launchTurn - curTurn;
            if (s >= H || own0[q.src] != 1 || q.arriveTurn - curTurn > HM) { ok = false; break; }
            double pf = (own0[q.dst] == 0 && tl[q.dst].ow[max(0, q.arriveTurn - curTurn - 1)] == 0) ? P.persistFracN : P.persistFrac;
            if (av[q.src][s] < q.amount * pf) { ok = false; break; }
            if (tl[q.src].tr[s] - dep[q.src][s] < q.amount) { ok = false; break; }
        }
        if (!ok || parts.empty()) continue;
        int y = parts[0].dst, T = parts[0].arriveTurn - curTurn;
        for (auto& q : parts) {
            int s = q.launchTurn - curTurn;
            dep[q.src][s] += q.amount;
            arr[y][T][1] += q.amount;
        }
        recompute(y);
        bool good = T >= 1 && T <= H && ownedRange(y, T, min(H, T + P.persistHold));
        if (good && P.persistSafe && anyEnemy && own0[y] != 1) {
            int lim = min(H, T + P.TP);
            for (int t = T + 1; t <= lim; t++) {
                if (tl[y].ow[t] != 1) { good = false; break; }
                if (tl[y].tr[t] + extMargin(y, t, 0) < -P.persistTol) { good = false; break; }
            }
        }
        if (!good) {
            for (auto& q : parts) {
                int s = q.launchTurn - curTurn;
                dep[q.src][s] -= q.amount;
                arr[y][T][1] -= q.amount;
            }
            recompute(y);
            continue;
        }
        for (auto& q : parts) {
            int s = q.launchTurn - curTurn;
            if (s == 0) orders.push_back({q.src, y, q.amount});
            else keep.push_back(q);
            recompute(q.src);
            computeAv(q.src);
        }
    }
    pend = keep;
    computeEX();
    computeAllAv();
}

struct Cand {
    double score = 0;
    int y = -1, T = -1, total = 0;
};

// my D-cost (my troops lost - enemy troops lost) for the arrival at step T, with x more of mine arriving
double fightCost(int y, int T, int x) {
    TL t2;
    simNode(y, T - 1, t2);
    int o = t2.ow[T - 1], t = t2.tr[T - 1];
    if (o) t += G[y];
    int s[3] = {0, 0, 0};
    s[o] = t;
    int a1 = arr[y][T][1] + x, a2 = arr[y][T][2];
    s[1] += a1; s[2] += a2;
    int o2 = o, t3 = t;
    resolve(o2, t3, a1, a2);
    int myLoss = s[1] - (o2 == 1 ? t3 : 0);
    int enLoss = s[2] - (o2 == 2 ? t3 : 0);
    // only my own arriving troops count as my spend here (garrison of mine counts too)
    return (double)myLoss - enLoss;
}

}  // namespace

bool setParam(const char* k, double v) {
#define PP(name) if (!strcmp(k, #name)) { P.name = (decltype(P.name))v; return true; }
    PP(alpha) PP(beta) PP(respW) PP(TP) PP(W) PP(mu) PP(xcap) PP(hold) PP(ownBonus) PP(enemyMult) PP(logi) PP(iters)
    PP(gainMargin) PP(needyDist) PP(betaCap) PP(betaMax) PP(betaRest) PP(hubMaxD) PP(logSlack) PP(farFirst) PP(behindTurn) PP(behindRespW) PP(t1Keep) PP(betaLate) PP(betaT0) PP(betaT1) PP(hubAfter) PP(beta1) PP(persist) PP(persistFrac) PP(persistFracN) PP(logiMode) PP(persistHold) PP(persistAll) PP(persistSafe) PP(persistTol) PP(aheadTurn) PP(aheadMargin) PP(aheadNeutral) PP(aheadBeta) PP(aheadHub) PP(needyBeta) PP(maxPayback) PP(compact) PP(nowCover) PP(wNear) PP(betaNear) PP(wMid) PP(betaMid)
#undef PP
    return false;
}

vector<Order> decide(const State& s) {
    N = (int)s.nodes.size();
    for (int i = 0; i < N; i++) {
        G[i] = s.nodes[i].growth;
        for (int j = 0; j < N; j++) D[i][j] = s.dist[i][j];
    }
    R = s.max_turns - s.turn + 1;
    H = min(HM, R);
    memset(arr, 0, sizeof(arr));
    memset(dep, 0, sizeof(dep));
    for (int i = 0; i < N; i++) { own0[i] = s.nodes[i].owner; tr0[i] = s.nodes[i].troops; }
    for (auto& f : s.fleets) if (f.turns_left <= HM) arr[f.to][f.turns_left][f.owner] += f.troops;
    orders.clear();
    for (int i = 0; i < N; i++) recompute(i);

    anyEnemy = false;
    for (int i = 0; i < N; i++) if (own0[i] == 2) anyEnemy = true;
    for (auto& f : s.fleets) if (f.owner == 2) anyEnemy = true;
    {
        long long tot[3] = {0, 0, 0}, gg[3] = {0, 0, 0};
        for (int i = 0; i < N; i++) { tot[own0[i]] += tr0[i]; gg[own0[i]] += G[i]; }
        for (auto& f : s.fleets) tot[f.owner] += f.troops;
        long long proj = (tot[1] - tot[2]) + (gg[1] - gg[2]) * (long long)(R - 1);
        respNow = P.respW;
        if (s.turn >= P.behindTurn && proj < 0) respNow = P.behindRespW;
        projD = proj;
        int neutralLeft = 0;
        for (int i = 0; i < N; i++) if (own0[i] == 0) neutralLeft++;
        aheadMode = (s.turn >= P.aheadTurn && proj > P.aheadMargin && neutralLeft <= P.aheadNeutral);
    }

    turnOne = (s.turn == 1);
    {
        double f = 0;
        if (P.betaT1 > P.betaT0) f = min(1.0, max(0.0, (double)(s.turn - P.betaT0) / (P.betaT1 - P.betaT0)));
        betaNow = P.beta + (P.betaLate - P.beta) * f;
        logiNow = (s.turn >= P.hubAfter) ? 2 : P.logi;
        if (aheadMode) {
            if (P.aheadBeta > 0) betaNow = P.aheadBeta;
            if (P.aheadHub) logiNow = 2;
        }
    }
    for (int x = 0; x < N; x++) {
        int c = 0;
        for (int j = 0; j < N; j++) if (j != x) ord[x][c++] = j;
        sort(ord[x], ord[x] + c, [&](int a, int b) { return D[x][a] < D[x][b]; });
    }
    computeEX();
    computeAllAv();

    curTurn = s.turn;
    if (s.turn == 1) { pend.clear(); nextPid = 0; }
    if (P.persist) persistPlans();
    else pend.clear();

    // ---------- proactive reinforcement of nodes with negative margin
    if (anyEnemy) {
        double marg[MAXN];
        vector<int> needy;
        for (int i = 0; i < N; i++) {
            marg[i] = 1e18;
            if (own0[i] != 1) continue;
            bool lost = false;
            for (int k = 0; k <= H; k++) if (tl[i].ow[k] != 1) { lost = true; break; }
            if (lost) continue;
            int lim = min(P.TP, H);
            if (P.needyBeta > 0) {
                double sb = betaNow; betaNow = P.needyBeta;
                for (int t = 1; t <= lim; t++) marg[i] = min(marg[i], tl[i].tr[t] + extMargin(i, t, 0));
                betaNow = sb;
            } else
                for (int t = 1; t <= lim; t++) marg[i] = min(marg[i], tl[i].tr[t] + EX[i][t]);
            if (marg[i] < 0) needy.push_back(i);
        }
        sort(needy.begin(), needy.end(), [&](int a, int b) { return marg[a] < marg[b]; });
        for (int x : needy) {
            double need = -marg[x];
            int hs[MAXN], nh = 0;
            for (int k = 0; k < N; k++) if (k != x && own0[k] == 1 && av[k][0] > 0 && D[k][x] <= P.needyDist) hs[nh++] = k;
            sort(hs, hs + nh, [&](int a, int b) { return D[a][x] < D[b][x]; });
            for (int a = 0; a < nh && need > 0; a++) {
                int k = hs[a];
                int amt = min(av[k][0], (int)ceil(need));
                commitLaunch(k, x, 0, amt);
                recompute(k); recompute(x);
                computeAv(k);
                need -= amt;
            }
        }
        computeEX();
        computeAllAv();
    }

    // ---------- plan loop
#ifdef BOT_DEBUG
    for (int m = 0; m < N; m++) if (own0[m] == 1) {
        double mg = 1e18; int lim = min(P.TP, H);
        for (int t = 1; t <= lim; t++) mg = min(mg, tl[m].tr[t] + EX[m][t]);
        DBG("node %d tr=%d av0=%d av5=%d marg=%.1f\n", m, tr0[m], av[m][0], av[m][min(5, H - 1)], mg);
    }
#endif
    for (int iter = 0; iter < P.iters; iter++) {
        Cand best;
        vector<pair<int, int>> bestAlloc;  // (src, amount)
        for (int y = 0; y < N; y++) {
            // skip if mine from some step through the horizon (already owned or captured by plan)
            if (tl[y].ow[H] == 1) {
                bool lostAfterNow = false;
                bool seenMine = (tl[y].ow[0] == 1);
                for (int k = 1; k <= H; k++) {
                    if (tl[y].ow[k] == 1) seenMine = true;
                    else if (seenMine) { lostAfterNow = true; break; }
                }
                if (!lostAfterNow) continue;
            }
            bool enemyInvolved = false;
            for (int k = 0; k <= H; k++) if (tl[y].ow[k] == 2) { enemyInvolved = true; break; }
            for (int k = 1; k <= H && !enemyInvolved; k++) if (arr[y][k][2]) enemyInvolved = true;
            int dmin = 99;
            for (int m = 0; m < N; m++) if (m != y && tl[m].ow[H] == 1) dmin = min(dmin, D[m][y]);
            if (dmin > H) continue;
            int Tmax = min(H - 1, dmin + P.W);
            double bestLocal = 0; int lT = -1, lTotal = 0;
            vector<pair<int, int>> lAlloc;
            for (int T = dmin; T <= Tmax; T++) {
                if (R - T <= 0) break;
                // eligible sources, closest first (latest launch)
                int srcs[MAXN], ns = 0, sumAv = 0;
                for (int m = 0; m < N; m++) {
                    if (m == y) continue;
                    int sl = T - D[m][y];
                    if (sl < 0 || sl >= H) continue;
                    if (av[m][sl] <= 0) continue;
                    srcs[ns++] = m; sumAv += av[m][sl];
                }
                if (sumAv <= 0) continue;
                if (enemyInvolved || !P.farFirst) sort(srcs, srcs + ns, [&](int a, int b) { return D[a][y] < D[b][y]; });
                else sort(srcs, srcs + ns, [&](int a, int b) { return D[a][y] > D[b][y]; });
                int holdTo = min(H, T + P.hold);
                int need = needAt(y, T, sumAv, holdTo);
                if (need <= 0) continue;
                int ownerBefore = tl[y].ow[T - 1];
                // enemy response buffer
                int total = need;
                if (enemyInvolved && respNow > 0) {
                    for (int it2 = 0; it2 < 2; it2++) {
                        // farthest source used determines first launch
                        int rem = total, farD = 0;
                        for (int a = 0; a < ns && rem > 0; a++) { int m = srcs[a]; rem -= av[m][T - D[m][y]]; farD = max(farD, D[m][y]); }
                        int s0 = T - farD;
                        double resp = 0;
                        for (int e = 0; e < N; e++) {
                            if (e == y) continue;
                            int d = D[e][y];
                            if (s0 + 1 + d > T) continue;
                            int se = T - d;
                            if (tl[e].ow[se] == 2) resp += tl[e].tr[se];
                        }
                        total = need + (int)ceil(resp * respNow);
                    }
                    if (total > sumAv) continue;
                }
                // post-capture safety
                double extra = 0;
                if (anyEnemy) {
                    arr[y][T][1] += total;
                    TL t2; int lim = min(H, T + P.TP); simNode(y, lim, t2);
                    arr[y][T][1] -= total;
                    for (int t = T + 1; t <= lim; t++) {
                        if (t2.ow[t] != 1) { extra = 1e9; break; }
                        double def = t2.tr[t] + extMargin(y, t, total);
                        if (def < 0) extra = max(extra, -def);
                    }
                }
                if (y == dbgY) DBG("  y=%d T=%d sumAv=%d need=%d total=%d extra=%.1f\n", y, T, sumAv, need, total, extra);
                if (extra > P.xcap * need + 5) continue;
                total += (int)ceil(extra);
                if (total > sumAv) continue;
                double cost = max(0.0, fightCost(y, T, need));
                int Rr = R - T;
                bool mineBefore = (own0[y] == 1);
                double mult = (ownerBefore == 2) ? P.enemyMult : 1.0;
                if (mineBefore) mult = P.enemyMult;
                double gain = G[y] * (double)Rr * mult;
                if (gain - cost <= P.gainMargin) continue;
                if (ownerBefore == 0 && !mineBefore && T + cost / G[y] > P.maxPayback) continue;
                double sc;
                if (mineBefore) sc = P.ownBonus * G[y] * mult / (1.0 + cost + P.mu * total);
                else sc = G[y] * mult / (cost + 1.0 + G[y] * T + P.mu * (total - cost));
                if (sc <= bestLocal) continue;
                vector<pair<int, int>> cAlloc;
                {
                    int rem = total;
                    for (int a = 0; a < ns && rem > 0; a++) {
                        int m = srcs[a];
                        int take = min(rem, av[m][T - D[m][y]]);
                        if (take > 0) { cAlloc.push_back({m, take}); rem -= take; }
                    }
                    if (P.compact > 0) {
                        // fold small future parts into sources launching now
                        int fut = 0; bool hasNow = false;
                        for (auto& pr : cAlloc) { if (T - D[pr.first][y] > 0) fut += pr.second; else hasNow = true; }
                        if (hasNow && fut > 0 && fut <= P.compact * total) {
                            int spare = 0;
                            for (int a = 0; a < ns; a++) {
                                int m = srcs[a];
                                if (T - D[m][y] != 0) continue;
                                int used = 0;
                                for (auto& pr : cAlloc) if (pr.first == m) used += pr.second;
                                spare += av[m][0] - used;
                            }
                            if (spare >= fut) {
                                vector<pair<int, int>> na;
                                for (auto& pr : cAlloc) if (T - D[pr.first][y] == 0) na.push_back(pr);
                                int r2 = fut;
                                for (int a = 0; a < ns && r2 > 0; a++) {
                                    int m = srcs[a];
                                    if (T - D[m][y] != 0) continue;
                                    int used = 0;
                                    for (auto& pr : na) if (pr.first == m) used += pr.second;
                                    int take = min(r2, av[m][0] - used);
                                    if (take <= 0) continue;
                                    bool found = false;
                                    for (auto& pr : na) if (pr.first == m) { pr.second += take; found = true; }
                                    if (!found) na.push_back({m, take});
                                    r2 -= take;
                                }
                                cAlloc = na;
                            }
                        }
                    }
                }
                if (P.nowCover && !enemyInvolved && !mineBefore) {
                    int nowSum = 0; bool later = false;
                    for (auto& pr : cAlloc) { if (T - D[pr.first][y] == 0) nowSum += pr.second; else later = true; }
                    if (later && nowSum > 0 && nowSum < need) continue;
                }
                bestLocal = sc; lT = T; lTotal = total;
                lAlloc = cAlloc;
            }
            if (lT >= 0 && bestLocal > best.score) {
                best.score = bestLocal; best.y = y; best.T = lT; best.total = lTotal;
                bestAlloc = lAlloc;
            }
        }
        if (best.y < 0) break;
        DBG("PLAN y=%d T=%d score=%.4f total=%d:", best.y, best.T, best.score, best.total);
        for (auto& pr : bestAlloc) DBG(" %d(s=%d,%d)", pr.first, best.T - D[pr.first][best.y], pr.second);
        DBG("\n");
        bool hasLater = false, hasNow = false;
        for (auto& pr : bestAlloc) { if (best.T - D[pr.first][best.y] > 0) hasLater = true; else hasNow = true; }
        bool multi = hasLater && (hasNow || P.persistAll);
        int pid = nextPid++;
        for (auto& pr : bestAlloc) {
            int m = pr.first;
            int sl = best.T - D[m][best.y];
            commitLaunch(m, best.y, sl, pr.second);
            if (multi && sl > 0 && P.persist) pend.push_back({m, best.y, curTurn + sl, pr.second, curTurn + best.T, pid});
            recompute(m);
        }
        recompute(best.y);
        computeEX();
        computeAllAv();
    }

    // ---------- redistribution to front
    if (P.logi && anyEnemy && R > 10) {
        int nearEnemy[MAXN];
        for (int i = 0; i < N; i++) {
            nearEnemy[i] = 99;
            for (int j = 0; j < N; j++) if (j != i && own0[j] == 2) nearEnemy[i] = min(nearEnemy[i], D[j][i]);
        }
        int hub = -1;
        if (logiNow == 2) {
            double bc = 1e18;
            for (int h = 0; h < N; h++) {
                if (own0[h] != 1) continue;
                bool sec = true;
                for (int k = 0; k <= H; k++) if (tl[h].ow[k] != 1) { sec = false; break; }
                if (!sec) continue;
                double c = 0;
                for (int x = 0; x < N; x++) if (own0[x] == 1 && x != h) {
                    c += G[x] * max(0, D[h][x] + 1 - nearEnemy[x]) * 10.0 + 0.1 * D[h][x];
                }
                c += 0.5 * nearEnemy[h];
                if (c < bc) { bc = c; hub = h; }
            }
        }
        double lmarg[MAXN];
        if (P.logiMode > 0) {
            double sb = betaNow;
            if (P.logiMode == 2) betaNow = 1.0;
            int lim = min(P.TP, H);
            for (int k = 0; k < N; k++) {
                lmarg[k] = 1e18;
                if (own0[k] != 1) continue;
                for (int t = 1; t <= lim; t++) lmarg[k] = min(lmarg[k], tl[k].tr[t] + extMargin(k, t, 0));
            }
            betaNow = sb;
        }
        for (int i = 0; i < N; i++) if (own0[i] == 1 && av[i][0] > 0) {
            if (logiNow == 2) {
                if (hub >= 0 && hub != i && D[i][hub] <= P.hubMaxD) {
                    int amt = av[i][0];
                    commitLaunch(i, hub, 0, amt);
                    recompute(i); recompute(hub);
                    computeAv(i);
                }
                continue;
            }
            int best = -1;
            for (int k = 0; k < N; k++) if (k != i && own0[k] == 1 && tl[k].ow[H] == 1) {
                if (nearEnemy[k] < nearEnemy[i] && D[i][k] + nearEnemy[k] <= nearEnemy[i] + P.logSlack) {
                    if (P.logiMode > 0) {
                        if (best < 0 || lmarg[k] < lmarg[best] - 1e-9 ||
                            (fabs(lmarg[k] - lmarg[best]) < 1e-9 && D[i][k] < D[i][best])) best = k;
                    } else if (best < 0 || D[i][k] < D[i][best] ||
                        (D[i][k] == D[i][best] && nearEnemy[k] < nearEnemy[best])) best = k;
                }
            }
            if (best >= 0) {
                int amt = av[i][0];
                commitLaunch(i, best, 0, amt);
                recompute(i); recompute(best);
                computeAv(i);
            }
        }
    }
    return orders;
}
