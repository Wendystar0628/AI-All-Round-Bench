#include "engine.hpp"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>
#include <cstdio>
#include <vector>

#ifdef BOT_TEST
#ifndef BOT_MODENAME
#define BOT_MODENAME g_modeA
#endif
extern double g_budgetMs;
extern int BOT_MODENAME;
#ifdef BOT_MODE_INIT
double g_budgetMs = 26.0;
int BOT_MODENAME = BOT_MODE_INIT;
#endif
#define g_mode BOT_MODENAME
#else
const double g_budgetMs = 26.0;
#define g_mode 0
#endif

namespace {

constexpr int MAXN = 32;
constexpr int MAXF = 768;
constexpr int MAXK = 22;
constexpr int MAXO = 640;
#ifndef P_KA
#define P_KA 0.3
#endif
#ifndef P_KR
#define P_KR 10
#endif
#ifndef P_RA
#define P_RA 0.3
#endif
#ifndef P_AE
#define P_AE 1
#endif
#ifndef P_RKA
#define P_RKA 0.3
#endif
#ifndef P_RRA
#define P_RRA 0.3
#endif
#ifndef P_RKM
#define P_RKM 0
#endif
#ifndef P_MARGIN
#define P_MARGIN 0.0
#endif
#ifndef P_MARGINREL
#define P_MARGINREL 0.0
#endif
#ifndef P_DM
#define P_DM 0.0
#endif
#ifndef P_DA
#define P_DA 0
#endif
#ifndef P_SC
#define P_SC 20
#endif
#ifndef P_KM
#define P_KM 0
#endif
#ifndef P_FOCUS
#define P_FOCUS 0
#endif
#ifndef P_GCAP
#define P_GCAP 1000
#endif
#ifndef P_WG
#define P_WG 0.8
#endif
#ifndef P_NT
#define P_NT 6
#endif
#ifndef P_H
#define P_H 8
#endif
#ifndef P_WORST
#define P_WORST 1.0
#endif

int NN = 0;
int g_dbgFirst = 0;
int MAXT = 200;
int GG[MAXN];
int DD[MAXN][MAXN];
int ORD[MAXN][MAXN];

struct FS {
    int turn;
    unsigned char ow[MAXN];
    int tr[MAXN];
    int nf;
    unsigned char fo[MAXF], ffr[MAXF], fto[MAXF];
    int ft[MAXF];
    short fr[MAXF];
};

inline void resolveBattle(unsigned char& ow, int& tr, int a1, int a2) {
    int v[3];
    bool p[3];
    v[0] = ow == 0 ? tr : 0;
    p[0] = ow == 0;
    v[1] = (ow == 1 ? tr : 0) + a1;
    p[1] = (ow == 1) || a1 > 0;
    v[2] = (ow == 2 ? tr : 0) + a2;
    p[2] = (ow == 2) || a2 > 0;
    int idx[3], val[3], c = 0;
    for (int k = 0; k < 3; ++k) {
        if (!p[k]) continue;
        int pos = c;
        while (pos > 0 && v[k] > val[pos - 1]) {
            idx[pos] = idx[pos - 1];
            val[pos] = val[pos - 1];
            --pos;
        }
        idx[pos] = k;
        val[pos] = v[k];
        ++c;
    }
    if (c == 1) {
        ow = (unsigned char)idx[0];
        tr = val[0];
        return;
    }
    if (val[0] == val[1]) {
        tr = 0;
    } else {
        ow = (unsigned char)idx[0];
        tr = val[0] - val[1];
    }
}

void simStep(FS& s, const Order* a, int na, const Order* b, int nb) {
    const int n = NN;
    for (int pass = 0; pass < 2; ++pass) {
        const Order* o = pass == 0 ? a : b;
        const int cnt = pass == 0 ? na : nb;
        const unsigned char who = pass == 0 ? 1 : 2;
        for (int i = 0; i < cnt; ++i) {
            const int f = o[i].from, t = o[i].to, q = o[i].troops;
            if (f < 0 || f >= n || t < 0 || t >= n) continue;
            if (s.ow[f] != who || f == t || q <= 0 || q > s.tr[f]) continue;
            s.tr[f] -= q;
            if (s.nf < MAXF) {
                s.fo[s.nf] = who;
                s.ft[s.nf] = q;
                s.ffr[s.nf] = (unsigned char)f;
                s.fto[s.nf] = (unsigned char)t;
                s.fr[s.nf] = (short)DD[f][t];
                ++s.nf;
            }
        }
    }
    for (int i = 0; i < n; ++i)
        if (s.ow[i]) s.tr[i] += GG[i];
    int s1[MAXN], s2[MAXN];
    unsigned char has[MAXN];
    for (int i = 0; i < n; ++i) {
        s1[i] = 0;
        s2[i] = 0;
        has[i] = 0;
    }
    int w = 0;
    for (int i = 0; i < s.nf; ++i) {
        if (--s.fr[i] == 0) {
            const int t = s.fto[i];
            if (s.fo[i] == 1)
                s1[t] += s.ft[i];
            else
                s2[t] += s.ft[i];
            has[t] = 1;
        } else {
            if (w != i) {
                s.fo[w] = s.fo[i];
                s.ft[w] = s.ft[i];
                s.ffr[w] = s.ffr[i];
                s.fto[w] = s.fto[i];
                s.fr[w] = s.fr[i];
            }
            ++w;
        }
    }
    s.nf = w;
    for (int i = 0; i < n; ++i)
        if (has[i]) resolveBattle(s.ow[i], s.tr[i], s1[i], s2[i]);
    ++s.turn;
}

struct Timeline {
    int K;
    int bdef[MAXK + 1][MAXN];
    int bour[MAXK + 1][MAXN];
    unsigned char sow[MAXN];
    int str[MAXN];
    short fallK[MAXN];
};

void computeTimeline(const FS& s, int me, Timeline& tl) {
    const int n = NN;
    int maxr = 0;
    for (int i = 0; i < s.nf; ++i)
        if (s.fr[i] > maxr) maxr = s.fr[i];
    int K = maxr;
    if (K > MAXT - s.turn + 1) K = MAXT - s.turn + 1;
    if (K > MAXK) K = MAXK;
    if (K < 0) K = 0;
    tl.K = K;
    int head[MAXK + 3], nxt[MAXF];
    for (int k = 0; k <= MAXK + 2; ++k) head[k] = -1;
    for (int i = 0; i < s.nf; ++i) {
        const int r = s.fr[i];
        if (r >= 1 && r <= K) {
            nxt[i] = head[r];
            head[r] = i;
        } else {
            nxt[i] = -1;
        }
    }
    unsigned char ow[MAXN];
    int tr[MAXN];
    for (int j = 0; j < n; ++j) {
        ow[j] = s.ow[j];
        tr[j] = s.tr[j];
        tl.fallK[j] = (ow[j] == me) ? 999 : 0;
    }
    for (int k = 0; k <= K; ++k) {
        if (k == K) {
            for (int j = 0; j < n; ++j) {
                tl.sow[j] = ow[j];
                tl.str[j] = tr[j];
            }
        }
        for (int j = 0; j < n; ++j)
            if (ow[j]) tr[j] += GG[j];
        int a1[MAXN], a2[MAXN];
        for (int j = 0; j < n; ++j) {
            a1[j] = 0;
            a2[j] = 0;
        }
        for (int f = head[k + 1]; f >= 0; f = nxt[f]) {
            const int t = s.fto[f];
            if (s.fo[f] == 1)
                a1[t] += s.ft[f];
            else
                a2[t] += s.ft[f];
        }
        for (int j = 0; j < n; ++j) {
            const unsigned char o = ow[j];
            const int t = tr[j];
            const int v0 = o == 0 ? t : 0;
            const int v1 = (o == 1 ? t : 0) + a1[j];
            const int v2 = (o == 2 ? t : 0) + a2[j];
            if (me == 1) {
                tl.bdef[k][j] = v0 + v2;
                tl.bour[k][j] = v1;
            } else {
                tl.bdef[k][j] = v0 + v1;
                tl.bour[k][j] = v2;
            }
            resolveBattle(ow[j], tr[j], a1[j], a2[j]);
            if (tl.fallK[j] == 999 && ow[j] != me) tl.fallK[j] = (short)(k + 1);
        }
    }
}

inline int needAt(const Timeline& tl, int j, int k) {
    if (k <= tl.K) return tl.bdef[k][j] - tl.bour[k][j] + 1;
    const int e = k - tl.K;
    const int o = tl.sow[j];
    if (o == 0) return tl.str[j] + 1;
    return tl.str[j] + GG[j] * (e + 1) + 1;
}

struct Params {
    double mrg;
    int mrgAdd;
    int defend;
    int ntgt;
    int rally;
    double gw;
    double dw;
    double killw;
    int rallyMode;   // 0 = all surplus, 1 = growth only, 2 = keep keepBase
    int keepBase;
    double keepAlpha;  // fraction of nearby enemy force to keep as garrison
    int keepRad;       // radius for nearby enemy force
    double reinfAlpha; // expected enemy reinforcement fraction
    int atkEnemy;      // 1 = may attack enemy-owned nodes
    int focus;         // >=0 : only this target
    int focusRad;      // >0 : all-in within this radius
    int keepMode;      // 1 : supply nodes forward only their growth
    int supplyCap;
    double defMargin;
    int defAdd;
};

struct Plan {
    int req, dstar, nd, extra;
    int di[MAXN], dt[MAXN];
};

int enemyReach(const FS& s, int foe, int j, int d) {
    int sum = 0;
    for (int i = 0; i < NN; ++i)
        if (s.ow[i] == foe && DD[i][j] <= d) sum += s.tr[i];
    return sum;
}

bool planTarget(const FS& s, const Timeline& tl, const int* avail, int j, double mul,
                int add, Plan& pl) {
    const int n = NN;
    int cum = 0;
    pl.nd = 0;
    const int lim = MAXT - s.turn + 1;
    for (int q = 0; q < n; ++q) {
        const int i = ORD[j][q];
        if (i == j || avail[i] <= 0) continue;
        const int d = DD[i][j];
        if (d > lim) break;
        cum += avail[i];
        pl.di[pl.nd] = i;
        pl.dt[pl.nd] = avail[i];
        ++pl.nd;
        int need = needAt(tl, j, d - 1);
        int req = (int)(need * mul) + add;
        if (req < 1) req = 1;
        if (cum >= req + pl.extra) {
            pl.req = req;
            pl.dstar = d;
            return true;
        }
    }
    return false;
}

void policy(const FS& s, int me, const Params& P, Order* out, int& no) {
    no = 0;
    const int n = NN;
    const int foe = 3 - me;
    Timeline tl;
    computeTimeline(s, me, tl);
    int avail[MAXN];
    int fe[MAXN];
    for (int j = 0; j < n; ++j) fe[j] = 99;
    for (int i = 0; i < n; ++i)
        if (s.ow[i] == foe)
            for (int j = 0; j < n; ++j)
                if (DD[j][i] < fe[j]) fe[j] = DD[j][i];
    int stage = -1;
    int bestfe = 99;
    if (P.keepMode) {
        for (int j = 0; j < n; ++j)
            if (s.ow[j] == me && fe[j] < bestfe) {
                bestfe = fe[j];
                stage = j;
            }
    }
    for (int j = 0; j < n; ++j) {
        if (s.ow[j] == me) {
            if (P.keepMode && j != stage && (P.keepMode == 1 || fe[j] <= bestfe + 2)) {
                int a = s.tr[j] - P.supplyCap;
                if (a < GG[j]) a = GG[j];
                if (a > s.tr[j]) a = s.tr[j];
                avail[j] = a;
            } else {
                int ef = 0;
                for (int i = 0; i < n; ++i)
                    if (s.ow[i] == foe && DD[i][j] <= P.keepRad) ef += s.tr[i];
                int keep = (int)(P.keepAlpha * ef);
                if (keep < P.keepBase) keep = P.keepBase;
                if (keep > s.tr[j]) keep = s.tr[j];
                avail[j] = s.tr[j] - keep;
            }
        } else {
            avail[j] = 0;
        }
    }
    const int rem0 = MAXT - s.turn + 1;

    int left[MAXN];
    for (int j = 0; j < n; ++j) left[j] = s.ow[j] == me ? s.tr[j] : 0;
    if (P.defend) {
        for (int guard = 0; guard < n; ++guard) {
            int best = -1, bk = 999;
            for (int j = 0; j < n; ++j)
                if (s.ow[j] == me && tl.fallK[j] < bk) {
                    bk = tl.fallK[j];
                    best = j;
                }
            if (best < 0) break;
            const int j = best;
            tl.fallK[j] = 999;
            int k = bk < 1 ? 1 : bk;
            int need = tl.bdef[k - 1][j] - tl.bour[k - 1][j] + 1;
            if (need <= 0) continue;
            need = (int)(need * (1.0 + P.defMargin)) + P.defAdd;
            for (int q = 0; q < n && need > 0; ++q) {
                const int i = ORD[j][q];
                if (i == j || left[i] <= 0) continue;
                if (DD[i][j] > k) break;
                const int take = need < left[i] ? need : left[i];
                left[i] -= take;
                need -= take;
                if (no < MAXO - 1) out[no++] = Order{i, j, take};
            }
        }
    }
    for (int j = 0; j < n; ++j)
        if (avail[j] > left[j]) avail[j] = left[j];

    unsigned char done[MAXN];
    for (int j = 0; j < n; ++j) done[j] = 0;
#ifdef BOT_TEST
    if (g_mode == 3 && g_dbgFirst) {
        g_dbgFirst = 0;
        for (int j = 0; j < n; ++j)
            if (s.ow[j] != me) {
                fprintf(stderr, "  tl%d:", j);
                for (int k = 0; k <= tl.K && k < 16; ++k) fprintf(stderr, " %d", tl.bdef[k][j] - tl.bour[k][j] + 1);
                fprintf(stderr, " | sow=%d str=%d K=%d", tl.sow[j], tl.str[j], tl.K);
            }
        fprintf(stderr, "%c", 10);
        fprintf(stderr, "  [t%d me%d] tl K=%d |", s.turn, me, tl.K);
        for (int j = 0; j < n; ++j) {
            if (s.ow[j] == me) continue;
            int need = needAt(tl, j, 5);
            fprintf(stderr, " n%d(o%d,g%d,need5=%d,fe=%d)", j, s.ow[j], GG[j], need, fe[j]);
        }
        fprintf(stderr, "%c", 10);
    }
#endif
#ifdef BOT_TEST
    const bool g_dbgFirst2 = g_dbgFirst;
#endif
    for (int it = 0; it < P.ntgt; ++it) {
        int bj = -1;
        double bsc = 0.0;
        Plan bp;
        for (int j = 0; j < n; ++j) {
            if (s.ow[j] == me || done[j]) continue;
            if (s.ow[j] == foe && !P.atkEnemy) continue;
            if (P.focus >= 0 && j != P.focus) continue;
            Plan pl;
            pl.extra = 0;
            if (P.focus >= 0 && P.focusRad > 0) {
                int cum = 0;
                pl.nd = 0;
                for (int q = 0; q < n; ++q) {
                    const int i = ORD[j][q];
                    if (i == j || avail[i] <= 0) continue;
                    if (DD[i][j] > P.focusRad) break;
                    cum += avail[i];
                    pl.di[pl.nd] = i;
                    pl.dt[pl.nd] = avail[i];
                    ++pl.nd;
                }
                int d = P.focusRad;
                if (d > MAXT - s.turn + 1) d = MAXT - s.turn + 1;
                int need = needAt(tl, j, d - 1);
                if (cum < need || need <= 0 || pl.nd == 0) continue;
                pl.req = cum;
                pl.dstar = d;
                const int rem2 = rem0 - pl.dstar;
                if (rem2 <= 0) continue;
                double num = P.gw * GG[j] * rem2 * (s.ow[j] == foe ? 2.0 : 1.0);
                const double sc = num / ((pl.req + 1.0) * (1.0 + P.dw * pl.dstar));
                if (sc > bsc) {
                    bsc = sc;
                    bj = j;
                    bp = pl;
                }
                continue;
            }
            const bool neutral = s.ow[j] == 0;
            const double mul = neutral ? 1.0 : 1.0 + P.mrg;
            const int add = neutral ? 0 : P.mrgAdd;
            if (!planTarget(s, tl, avail, j, mul, add, pl)) continue;
            if (!neutral && P.reinfAlpha > 0) {
                pl.extra = (int)(P.reinfAlpha * enemyReach(s, foe, j, pl.dstar));
                if (!planTarget(s, tl, avail, j, mul, add, pl)) continue;
            }
            const int need = needAt(tl, j, pl.dstar - 1);
            if (need <= 0) continue;
            const int rem = rem0 - pl.dstar;
            if (rem <= 0) continue;
            if (s.ow[j] == 0 && fe[j] <= pl.dstar) continue;  // enemy gets there first
            double num = P.gw * GG[j] * rem * (s.ow[j] == foe ? 2.0 : 1.0);
            if (s.ow[j] == foe) num += P.killw * (need > 1 ? need - 1 : 0);
            const double sc = num / ((pl.req + 1.0) * (1.0 + P.dw * pl.dstar));
#ifdef BOT_TEST
            if (g_mode == 3 && g_dbgFirst2)
                fprintf(stderr, "   tgt n%d own%d d=%d req=%d need=%d sc=%.2f nd=%d |", j, s.ow[j], pl.dstar, pl.req,
                        need, sc, pl.nd);
#endif
            if (sc > bsc) {
                bsc = sc;
                bj = j;
                bp = pl;
            }
        }
        if (bj < 0) break;
        done[bj] = 1;
        int rem = bp.req;
        for (int q = 0; q < bp.nd && rem > 0; ++q) {
            const int i = bp.di[q];
            int take = avail[i] < rem ? avail[i] : rem;
            if (take <= 0) continue;
            avail[i] -= take;
            rem -= take;
            if (no < MAXO - 1) out[no++] = Order{i, bj, take};
        }
    }

    if (P.rally && rem0 > 6) {
        int fm = -1, best = 99;
        for (int j = 0; j < n; ++j)
            if (s.ow[j] == me && fe[j] < best) {
                best = fe[j];
                fm = j;
            }
        if (fm >= 0) {
            for (int i = 0; i < n; ++i) {
                if (avail[i] <= 0 || i == fm || fe[i] <= best + 1) continue;
                int send = avail[i];
                if (P.rallyMode == 1) {
                    send = avail[i] < GG[i] ? avail[i] : GG[i];
                } else if (P.rallyMode == 2) {
                    send = avail[i] - P.keepBase;
                    if (send < 0) send = 0;
                }
                if (send <= 0) continue;
                if (no < MAXO - 1) out[no++] = Order{i, fm, send};
                avail[i] -= send;
            }
        }
    }
}

double evaluate(const FS& s) {
    long long t1 = 0, t2 = 0, g1 = 0, g2 = 0;
    bool a1 = false, a2 = false;
    for (int i = 0; i < NN; ++i) {
        if (s.ow[i] == 1) {
            t1 += s.tr[i];
            g1 += GG[i];
            a1 = true;
        } else if (s.ow[i] == 2) {
            t2 += s.tr[i];
            g2 += GG[i];
            a2 = true;
        }
    }
    for (int i = 0; i < s.nf; ++i) {
        if (s.fo[i] == 1) {
            t1 += s.ft[i];
            a1 = true;
        } else {
            t2 += s.ft[i];
            a2 = true;
        }
    }
    if (!a1 && !a2) return 0.0;
    if (!a2) return 1e7;
    if (!a1) return -1e7;
    int rem = MAXT - s.turn;
    if (rem < 0) rem = 0;
    if (rem > P_GCAP) rem = P_GCAP;
    return (double)(t1 - t2) + P_WG * (double)(g1 - g2) * rem;
}

Params PDEF{0.15, 2, 1, P_NT, 1, 1.0, 0.15, 0.0, 1, 0, P_KA, P_KR, P_RA, P_AE, -1, 0, P_KM, P_SC, P_DM, P_DA};
Params PROLL{0.15, 2, 1, 6, 1, 1.0, 0.15, 0.0, 0, 0, P_RKA, P_KR, P_RRA, 1, -1, 0, P_RKM};


double rollout(const FS& s0, const Order* my, int nmy, const Order* opp, int nopp, int H) {
    FS s = s0;
    simStep(s, my, nmy, opp, nopp);
    for (int h = 1; h < H; ++h) {
        if (s.turn > MAXT) break;
        Order a[MAXO], b[MAXO];
        int na = 0, nb = 0;
        policy(s, 1, PROLL, a, na);
        policy(s, 2, PROLL, b, nb);
        simStep(s, a, na, b, nb);
    }
    return evaluate(s);
}

void convert(const State& st, FS& fs) {
    fs.turn = st.turn;
    for (int i = 0; i < NN; ++i) {
        fs.ow[i] = (unsigned char)st.nodes[i].owner;
        fs.tr[i] = st.nodes[i].troops;
    }
    int k = 0;
    for (int i = 0; i < (int)st.fleets.size() && k < MAXF; ++i) {
        const Fleet& f = st.fleets[i];
        if (f.turns_left < 1) continue;
        fs.fo[k] = (unsigned char)f.owner;
        fs.ft[k] = f.troops;
        fs.ffr[k] = (unsigned char)f.from;
        fs.fto[k] = (unsigned char)f.to;
        fs.fr[k] = (short)f.turns_left;
        ++k;
    }
    fs.nf = k;
}

}  // namespace


std::vector<Order> decide(const State& s) {
    const auto t0 = std::chrono::steady_clock::now();
    const int n = (int)s.nodes.size();
    if (n != NN) {
        NN = n;
        MAXT = s.max_turns;
        for (int i = 0; i < n; ++i) {
            GG[i] = s.nodes[i].growth;
            for (int j = 0; j < n; ++j) DD[i][j] = distance(s.nodes[i].x, s.nodes[i].y, s.nodes[j].x, s.nodes[j].y);
        }
        for (int i = 0; i < n; ++i) {
            for (int j = 0; j < n; ++j) ORD[i][j] = j;
            std::sort(ORD[i], ORD[i] + n, [&](int a, int b) {
                if (DD[i][a] != DD[i][b]) return DD[i][a] < DD[i][b];
                return a < b;
            });
        }
    }
    FS st;
    convert(s, st);

    g_dbgFirst = 1;
    std::vector<Params> plist;
    plist.push_back(PDEF);
    for (double mrg : {0.0, 0.15, 0.5})
        for (int defend : {1, 0})
            for (int ntgt : {1, 3, 6})
                for (int rally : {1, 0}) {
                    Params p = PDEF;
                    p.mrg = mrg;
                    p.defend = defend;
                    p.ntgt = ntgt;
                    p.rally = rally;
                    p.rallyMode = (mrg == 0.0) ? 0 : 1;
                    plist.push_back(p);
                }
    plist.push_back(Params{0.15, 2, 1, 6, 1, 3.0, 0.15, 0.0, 1, 0, P_KA, P_KR, P_RA, P_AE, -1, 0, P_KM, P_SC, P_DM, P_DA});
#if P_FOCUS
    for (int j = 0; j < NN; ++j) {
        if (st.ow[j] != 2) continue;
        Params p = PDEF;
        p.focus = j;
        p.focusRad = 10;
        p.ntgt = 1;
        p.rally = 0;
        plist.push_back(p);
    }
#endif
    plist.push_back(Params{0.15, 2, 1, 6, 1, 0.3, 0.30, 0.0, 1, 0, P_KA, P_KR, P_RA, P_AE, -1, 0, P_KM, P_SC, P_DM, P_DA});
    plist.push_back(Params{0.15, 2, 1, 6, 1, 1.0, 0.15, 0.0, 0, 0, P_KA, P_KR, P_RA, P_AE, -1, 0, P_KM, P_SC, P_DM, P_DA});
    plist.push_back(Params{0.15, 2, 1, 6, 1, 1.0, 0.15, 0.0, 2, 20, P_KA, P_KR, P_RA, P_AE, -1, 0, P_KM, P_SC, P_DM, P_DA});

    std::vector<std::vector<Order>> cands;
    Order buf[MAXO];
    for (const Params& p : plist) {
        int no = 0;
        policy(st, 1, p, buf, no);
        std::vector<Order> v(buf, buf + no);
        bool dup = false;
        for (const auto& c : cands) {
            if (c.size() != v.size()) continue;
            bool same = true;
            for (size_t q = 0; q < c.size(); ++q)
                if (c[q].from != v[q].from || c[q].to != v[q].to || c[q].troops != v[q].troops) {
                    same = false;
                    break;
                }
            if (same) {
                dup = true;
                break;
            }
        }
        if (!dup) cands.push_back(v);
    }
    {
        bool dup = false;
        for (const auto& c : cands)
            if (c.empty()) dup = true;
        if (!dup) cands.push_back({});
    }

    if (g_mode == 1) return cands[0];
    // opponent replies
    std::vector<std::vector<Order>> oppCands;
    {
        Order buf2[MAXO];
        std::vector<Params> op;
        op.push_back(PDEF);
        {
            Params p = PDEF;
            p.mrg = 0.0;
            p.mrgAdd = 0;
            p.keepAlpha = 0.0;
            p.keepBase = 0;
            p.reinfAlpha = 0.0;
            p.rallyMode = 0;
            op.push_back(p);
        }
        {
            Params p = PDEF;
            p.ntgt = 0;
            p.rally = 0;
            op.push_back(p);
        }
        // concentrated attacks on our nodes
        int order[MAXN];
        for (int j = 0; j < NN; ++j) order[j] = j;
        std::sort(order, order + NN, [&](int a, int b) {
            if (st.tr[a] != st.tr[b]) return st.tr[a] < st.tr[b];
            return a < b;
        });
        int added = 0;
        for (int q = 0; q < NN && added < 3; ++q) {
            const int j = order[q];
            if (st.ow[j] != 1) continue;
            Params p = PDEF;
            p.focus = j;
            p.focusRad = 12;
            p.ntgt = 1;
            p.rally = 0;
            p.keepAlpha = 0.0;
            p.keepBase = 0;
            op.push_back(p);
            ++added;
        }
        for (const Params& p : op) {
            int no = 0;
            policy(st, 2, p, buf2, no);
            oppCands.push_back(std::vector<Order>(buf2, buf2 + no));
        }
    }

    const int nc = (int)cands.size();
    std::vector<double> scores(nc, 0.0);
    double best = -1e18;
    int bi = 0;
    for (int i = 0; i < nc; ++i) {
        double worst = 1e18, sum = 0;
        for (size_t r = 0; r < oppCands.size(); ++r) {
            const double sc = rollout(st, cands[i].data(), (int)cands[i].size(), oppCands[r].data(),
                                      (int)oppCands[r].size(), P_H);
            if (sc < worst) worst = sc;
            sum += sc;
        }
        const double sc = P_WORST * worst + (1.0 - P_WORST) * sum / oppCands.size();
        scores[i] = sc;
        if (sc > best) {
            best = sc;
            bi = i;
        }
        const auto el = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
        if (el > g_budgetMs) break;
    }
    if (P_MARGIN > 0 && bi != 0) {
        const double base = scores[0];
        double thr = base + P_MARGIN;
        const double rel = (base > 0 ? base : -base) * P_MARGINREL;
        if (rel > P_MARGIN) thr = base + rel;
        if (best < thr) bi = 0;
    }
#ifdef BOT_TEST
    if (g_mode == 4) {
        fprintf(stderr, "CH %d/%d:", bi, nc);
        for (int i = 0; i < nc; ++i) {
            fprintf(stderr, " [%.0f|", scores[i]);
            for (auto& o : cands[i]) fprintf(stderr, " %d>%d:%d", o.from, o.to, o.troops);
            fprintf(stderr, "]");
        }
        fprintf(stderr, "%c", 10);
    }
#endif
    return cands[bi];
}
