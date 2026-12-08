// v4: cleaned heuristic policy: in-flight defense with real avail, exact-cost expansion, hub streaming. No search.
#include "engine.hpp"
#include <algorithm>
#include <cstring>
#include <cstdint>
#include <vector>

namespace {
const int MAXN = 24;
const int RING = 32;
const int HP = 20;            // projection horizon (max distance)
const int INF = 1 << 29;

int N = 0;
int GR[MAXN];
int DI[MAXN][MAXN];
int NB[MAXN][MAXN];           // other nodes sorted by distance
int MAXT = 200;

struct GS {
    int turn, head;
    int owner[MAXN], troops[MAXN];
    int arr[RING][MAXN][2];
};
struct Ord { int from, to, x; };

inline void resolve(int& o, int& t, int a1, int a2) {
    int s[3] = {0, a1, a2};
    s[o] += t;
    int top = 0;
    if (s[1] > s[top]) top = 1;
    if (s[2] > s[top]) top = 2;
    int second = 0;
    for (int q = 0; q < 3; ++q) if (q != top && s[q] > second) second = s[q];
    if (s[top] == second) { t = 0; }
    else { o = top; t = s[top] - second; }
}

inline void applyOrders(GS& g, int p, const Ord* o, int n) {
    for (int i = 0; i < n; ++i) {
        if (o[i].x <= 0 || o[i].x > g.troops[o[i].from] || g.owner[o[i].from] != p || o[i].from == o[i].to) continue;
        g.troops[o[i].from] -= o[i].x;
        g.arr[(g.head + DI[o[i].from][o[i].to]) & (RING - 1)][o[i].to][p - 1] += o[i].x;
    }
}
inline void advance(GS& g) {
    int slot = (g.head + 1) & (RING - 1);
    for (int i = 0; i < N; ++i) {
        if (g.owner[i]) g.troops[i] += GR[i];
        int a1 = g.arr[slot][i][0], a2 = g.arr[slot][i][1];
        if (a1 | a2) {
            resolve(g.owner[i], g.troops[i], a1, a2);
            g.arr[slot][i][0] = g.arr[slot][i][1] = 0;
        }
    }
    g.head = slot;
    g.turn++;
}

#ifndef P_VH
#define P_VH 80
#endif
#ifndef P_BETA
#define P_BETA 256
#endif
#ifndef P_ALPHAN
#define P_ALPHAN 256
#endif
#ifndef P_ALPHAE
#define P_ALPHAE 256
#endif
#ifndef P_TH
#define P_TH 7
#endif
#ifndef P_THETA
#define P_THETA 0.0
#endif
#ifndef P_WS
#define P_WS 2
#endif
#ifndef P_WIN
#define P_WIN 4
#endif
#ifndef P_USESA
#define P_USESA 1
#endif
#ifndef P_ALPHANEAR
#define P_ALPHANEAR 256
#endif
#ifndef P_TERRD
#define P_TERRD 1
#endif
#ifndef P_MCAP0
#define P_MCAP0 0
#endif
#ifndef P_ENDX
#define P_ENDX 20
#endif
#ifndef P_ENDAE
#define P_ENDAE 0
#endif
#ifndef P_ENDSA
#define P_ENDSA 0
#endif
#ifndef P_TH2
#define P_TH2 7
#endif
#ifndef P_PB
#define P_PB 100000
#endif
#ifndef P_DCAP
#define P_DCAP 20
#endif
struct Params {
    int VH = P_VH;          // value horizon
    int betaQ = P_BETA;     // enemy potential weight (x/256) for my-node safety
    int alphaN = P_ALPHAN;  // enemy potential weight for neutral hold margin
    int alphaE = P_ALPHAE;  // enemy potential weight for enemy attack margin
    int TH = P_TH;          // threat horizon
    double theta = P_THETA; // neutral min gain ratio
    int WS = P_WS;          // hold-check window after capture
    int WIN = P_WIN;        // max arrival spread for multi-source missions
    int useSA = P_USESA;
    int endX = P_ENDX, endAlphaE = P_ENDAE, endUseSA = P_ENDSA;   // endgame mode
    int alphaNear = P_ALPHANEAR;  // neutral hold-margin weight for nodes on my side
    int terrDelta = P_TERRD;      // my-side if dMe + terrDelta <= dEn
    int TH2 = P_TH2;        // strict threat horizon (for low-ROI purchases)
    int PB = P_PB;          // payback (turns) above which a neutral is "low ROI"
    int DCAP = P_DCAP;      // max source distance counted in enemy potential for hold margins
    bool stream = true;
    double enemyMult = 1.0, defMult = 1.0, neutMult = 1.0;
};

struct Proj {
    int H;
    int own[HP + 1][MAXN];
    int tr[HP + 1][MAXN];
};

void project(const GS& g, Proj& P) {
    int rem = MAXT - g.turn + 1;
    P.H = std::min(HP, rem);
    for (int i = 0; i < N; ++i) { P.own[0][i] = g.owner[i]; P.tr[0][i] = g.troops[i]; }
    for (int k = 1; k <= P.H; ++k) {
        int slot = (g.head + k) & (RING - 1);
        for (int i = 0; i < N; ++i) {
            int o = P.own[k - 1][i], t = P.tr[k - 1][i];
            if (o) t += GR[i];
            int a1 = g.arr[slot][i][0], a2 = g.arr[slot][i][1];
            if (a1 | a2) resolve(o, t, a1, a2);
            P.own[k][i] = o; P.tr[k][i] = t;
        }
    }
}

// minimal extra troops of `me` arriving at step k at node j so that me owns j from k..H
int needKeep(const GS& g, const Proj& P, int j, int k, int me, int& neutralCost) {
    int en = 3 - me;
    int slot = (g.head + k) & (RING - 1);
    int o = P.own[k - 1][j], t = P.tr[k - 1][j];
    if (o) t += GR[j];
    int ame = g.arr[slot][j][me - 1], aen = g.arr[slot][j][en - 1];
    int sme = ame + (o == me ? t : 0);
    int sen = aen + (o == en ? t : 0);
    int sne = (o == 0 ? t : 0);
    int other = std::max(sen, sne);
    neutralCost = (o == 0) ? sne : 0;
    int x = 0, cur;
    if (sme > other) cur = sme - other;
    else if (o == me && sme == other) cur = 0;
    else { x = other - sme + 1; cur = 1; }
    for (int q = k + 1; q <= P.H; ++q) {
        int sl = (g.head + q) & (RING - 1);
        cur += GR[j] + g.arr[sl][j][me - 1];
        int e = g.arr[sl][j][en - 1];
        if (e > cur) { x += e - cur; cur = 0; }
        else cur -= e;
    }
    return x;
}

struct Mission {
    int target, k, need, nsrc;
    int src[MAXN], amt[MAXN];
    double score;
};

int policy(const GS& g, int me, const Params& PR0, Ord* out) {
    const int en = 3 - me;
    Params PR = PR0;
    const bool endMode = (MAXT - g.turn + 1 <= PR.endX);
    if (endMode) { PR.alphaE = PR.endAlphaE; PR.useSA = PR.endUseSA; }
    Proj P; project(g, P);
    const int T = P.H;
    const int TH = std::min(PR.TH, T);
    const int rem = MAXT - g.turn + 1;
    int nout = 0;

    int myAv[MAXN][HP + 1], ec[MAXN][HP + 1];
    bool hasM[MAXN], hasE[MAXN], secure[MAXN];
    int mine[MAXN], nm = 0, ne = 0;
    for (int i = 0; i < N; ++i) {
        int mn = INF; bool ok = true; hasM[i] = false; hasE[i] = false;
        for (int s = T; s >= 0; --s) {
            if (P.own[s][i] != me) ok = false;
            if (ok) { mn = std::min(mn, P.tr[s][i]); myAv[i][s] = mn; if (mn > 0) hasM[i] = true; }
            else myAv[i][s] = 0;
            if (P.own[s][i] == en) { ec[i][s] = P.tr[s][i]; if (ec[i][s] > 0) hasE[i] = true; }
            else ec[i][s] = 0;
        }
        secure[i] = (g.owner[i] == me && ok);
        if (g.owner[i] == me) mine[nm++] = i;
        else if (g.owner[i] == en) ne++;
    }
    if (nm == 0) return 0;

    static int Epot[MAXN][HP + 2], Hpot[MAXN][HP + 2], EpotN[MAXN][HP + 2];
    for (int i = 0; i < N; ++i) {
        for (int t = 0; t <= T; ++t) { Epot[i][t] = 0; Hpot[i][t] = 0; EpotN[i][t] = 0; }
        for (int q = 0; q < N; ++q) {
            if (q == i) continue;
            int d = DI[q][i];
            if (hasE[q]) for (int t = d; t <= T; ++t) Epot[i][t] += ec[q][t - d];
            if (hasE[q] && d <= PR.DCAP) for (int t = d; t <= T; ++t) EpotN[i][t] += ec[q][t - d];
            if (hasM[q]) for (int t = d + 1; t <= T; ++t) Hpot[i][t] += myAv[q][t - d - 1];
        }
    }
    int avail[MAXN];   // real availability (in-flight threats only)
    for (int i = 0; i < N; ++i) avail[i] = secure[i] ? myAv[i][0] : 0;

    static int S[MAXN][HP + 2], suf[MAXN][HP + 3];
    int SA[MAXN], SA2[MAXN];
    const int TH2 = std::min(PR.TH2, T);
    auto computeSAx = [&](int THx, int* SAx) {
        if (!PR.useSA) { for (int a = 0; a < nm; ++a) SAx[mine[a]] = avail[mine[a]]; return; }
        for (int a = 0; a < nm; ++a) {
            int i = mine[a];
            if (!secure[i]) continue;
            int mn = INF;
            for (int t = T + 1; t > THx; --t) suf[i][t] = INF;
            for (int t = THx; t >= 1; --t) { mn = std::min(mn, S[i][t]); suf[i][t] = mn; }
            suf[i][0] = mn;
        }
        for (int a = 0; a < nm; ++a) {
            int m = mine[a];
            SAx[m] = 0;
            if (!secure[m]) continue;
            int v = std::min(avail[m], suf[m][1]);
            for (int b = 0; b < nm && v > 0; ++b) {
                int i = mine[b];
                if (i == m || !secure[i]) continue;
                int d = DI[m][i] + 1;
                if (d <= THx) v = std::min(v, suf[i][d]);
            }
            SAx[m] = std::max(0, v);
        }
    };
    auto computeSA = [&]() { computeSAx(TH2, SA2); computeSAx(TH, SA); };
    for (int i = 0; i < N; ++i) SA[i] = SA2[i] = 0;
    for (int a = 0; a < nm; ++a) {
        int i = mine[a];
        if (!secure[i]) continue;
        for (int t = 1; t <= T; ++t) S[i][t] = P.tr[t][i] + Hpot[i][t] - ((PR.betaQ * Epot[i][t]) >> 8);
    }
    auto removeTroops = [&](int m, int a) {
        avail[m] -= a;
        for (int i = 0; i < N; ++i) {
            if (i == m) { if (secure[i]) for (int t = 1; t <= T; ++t) S[i][t] -= a; continue; }
            int d = DI[m][i] + 1;
            for (int t = d; t <= T; ++t) Hpot[i][t] -= a;
            if (secure[i]) for (int t = d; t <= T; ++t) S[i][t] -= a;
        }
    };

    // Phase A: defend nodes that fall to in-flight fleets (real avail)
    for (int a = 0; a < nm; ++a) {
        int j = mine[a];
        if (secure[j]) continue;
        int pot = 0, ns = 0, srcs[MAXN];
        for (int r = 0; r < N - 1; ++r) {
            int m = NB[j][r];
            if (g.owner[m] != me || avail[m] <= 0) continue;
            int k = DI[m][j];
            if (k > T) break;
            srcs[ns++] = m; pot += avail[m];
            int nc; int base = needKeep(g, P, j, k, me, nc);
            if (base <= 0) break;
            if (pot < base) continue;
            int left = base;
            for (int q = 0; q < ns && left > 0; ++q) {
                int x = std::min(avail[srcs[q]], left);
                out[nout++] = {srcs[q], j, x}; removeTroops(srcs[q], x); left -= x;
            }
            break;
        }
    }
    computeSA();

    // Phase C: missions
    const int* SAv = SA;
    auto build = [&](int j, Mission& M) -> bool {
        const int* SA = SAv;
        if (g.owner[j] == 0 && P.tr[0][j] > PR.PB * GR[j]) SA = SA2;
        int kmin = 1;
        if (g.owner[j] == 0) {
            for (int k = 1; k <= T; ++k) if (P.own[k][j] == en) { kmin = k + 1; break; }
        }
        int pot = 0; int ns = 0; int srcs[MAXN]; int used[MAXN]; int firstK = -1;
        for (int r = 0; r < N - 1; ++r) {
            int m = NB[j][r];
            if (g.owner[m] != me || SA[m] <= 0) continue;
            int k = DI[m][j];
            if (k < kmin) continue;
            if (k > T) break;
            if (firstK < 0) firstK = k;
            if (k > firstK + PR.WIN) break;
            srcs[ns++] = m;
            pot += SA[m];
            int ncost = 0;
            int base = needKeep(g, P, j, k, me, ncost);
            if (base <= 0) return false;
            if (pot < base) continue;
            int ownerAtK = P.own[k - 1][j];
            int need = base;
            int alphaQ = (ownerAtK == 0) ? PR.alphaN : PR.alphaE;
#ifndef P_ENDRAIDF
#define P_ENDRAIDF 0.3
#endif
#if 1
            if (ownerAtK == en && endMode) {
                int tot = 0;
                for (int a2 = 0; a2 < nm; ++a2) tot += SA[mine[a2]];
                if (base > P_ENDRAIDF * tot) alphaQ = PR0.alphaE;
            }
#endif
            if (ownerAtK == 0 && PR.alphaNear != PR.alphaN) {
                int dMe = INF, dEn = INF;
                for (int q = 0; q < N; ++q) {
                    if (g.owner[q] == me) dMe = std::min(dMe, DI[q][j]);
                    else if (g.owner[q] == en) dEn = std::min(dEn, DI[q][j]);
                }
                if (dMe + PR.terrDelta <= dEn) alphaQ = PR.alphaNear;
            }
            if (alphaQ > 0) {
                int left = base;
                for (int q = 0; q < ns; ++q) { used[q] = std::min(SA[srcs[q]], left); left -= used[q]; }
                int margin = 0;
                int tEnd = std::min(T, k + PR.WS);
                for (int t = k; t <= tEnd; ++t) {
                    int h = Hpot[j][t];
                    for (int q = 0; q < ns; ++q) if (DI[srcs[q]][j] + 1 <= t) h -= used[q];
                    if (h < 0) h = 0;
                    int def = ((alphaQ * EpotN[j][t]) >> 8) - GR[j] * (t - k) - h;
                    if (def > margin) margin = def;
                }
#ifdef P_MCAPK
                if (ownerAtK == 0) margin = std::min(margin, (int)(P_MCAPK * ncost) + P_MCAP0);
#endif
                need += margin;
            }
            if (pot < need) continue;
            int vt = std::min(rem - k, PR.VH);
            if (vt <= 0) return false;
            double gain;
            if (ownerAtK == 0) {
                gain = (double)GR[j] * vt - ncost;
                if (gain <= PR.theta * ncost) return false;
                gain *= PR.neutMult;
            } else {
                gain = 2.0 * GR[j] * vt * PR.enemyMult;
            }
            M.target = j; M.k = k; M.need = need; M.nsrc = 0;
            int left = need;
            for (int q = 0; q < ns && left > 0; ++q) {
                int x = std::min(SA[srcs[q]], left);
                M.src[M.nsrc] = srcs[q]; M.amt[M.nsrc] = x; M.nsrc++;
                left -= x;
            }
            M.score = gain / (need + 1.0);
            return true;
        }
        return false;
    };
    static Mission ms[MAXN];
    int order[MAXN]; int nmi = 0;
    for (int j = 0; j < N; ++j) {
        if (g.owner[j] == me) continue;
        if (build(j, ms[nmi])) { order[nmi] = nmi; nmi++; }
    }
    std::sort(order, order + nmi, [&](int a, int b) { return ms[a].score > ms[b].score; });
    Mission M;
    for (int a = 0; a < nmi; ++a) {
        int j = ms[order[a]].target;
        if (a > 0) { if (!build(j, M)) continue; }
        else M = ms[order[a]];
        for (int q = 0; q < M.nsrc; ++q) {
            int m = M.src[q];
            if (M.amt[q] > 0) { out[nout++] = {m, j, M.amt[q]}; removeTroops(m, M.amt[q]); }
        }
        computeSA();
    }
    // Phase D: streaming (real avail) toward the front
    if (PR.stream && ne > 0) {
        for (int a = 0; a < nm; ++a) {
            int i = mine[a];
            if (avail[i] <= 0 || !secure[i]) continue;
            int e = -1;
            for (int r = 0; r < N - 1; ++r) if (g.owner[NB[i][r]] == en) { e = NB[i][r]; break; }
            if (e < 0) continue;
            int de = DI[i][e];
            int best = -1, bestv = INF;
            for (int b = 0; b < nm; ++b) {
                int f = mine[b];
                if (f == i || !secure[f]) continue;
                if (DI[f][e] >= de || DI[i][f] >= de) continue;
                int v = (DI[i][f] + DI[f][e]) * 100 + DI[i][f];
                if (v < bestv) { bestv = v; best = f; }
            }
            if (best >= 0) {
                int amt = avail[i];
                out[nout++] = {i, best, amt};
                avail[i] = 0;
            }
        }
    }
    return nout;
}

void initStatic(const State& s) {
    N = (int)s.nodes.size();
    MAXT = s.max_turns;
    for (int i = 0; i < N; ++i) {
        GR[i] = s.nodes[i].growth;
        for (int j = 0; j < N; ++j) DI[i][j] = s.dist[i][j];
    }
    for (int i = 0; i < N; ++i) {
        int c = 0;
        for (int j = 0; j < N; ++j) if (j != i) NB[i][c++] = j;
        std::stable_sort(NB[i], NB[i] + c, [&](int a, int b) { return DI[i][a] < DI[i][b]; });
    }
}

void loadState(const State& s, GS& g) {
    std::memset(&g, 0, sizeof(g));
    g.turn = s.turn; g.head = 0;
    for (int i = 0; i < N; ++i) { g.owner[i] = s.nodes[i].owner; g.troops[i] = s.nodes[i].troops; }
    for (const auto& f : s.fleets) g.arr[f.turns_left & (RING - 1)][f.to][f.owner - 1] += f.troops;
}
} // namespace

std::vector<Order> decide(const State& s) {
    if (N == 0 || s.turn == 1) initStatic(s);
    GS g; loadState(s, g);
    Params PR;
    Ord buf[MAXN * MAXN];
    int n = policy(g, 1, PR, buf);
    std::vector<Order> res;
    int left[MAXN];
    for (int i = 0; i < N; ++i) left[i] = g.troops[i];
    for (int i = 0; i < n; ++i) {
        if (buf[i].x <= 0 || buf[i].x > left[buf[i].from]) continue;
        left[buf[i].from] -= buf[i].x;
        res.push_back({buf[i].from, buf[i].to, buf[i].x});
    }
    return res;
}
