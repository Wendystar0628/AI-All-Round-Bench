// 攻城略地 — value-based planner (expansion, staging, strikes, defence)
// Principles:
//  * Combat destroys troops symmetrically, so the score differential only moves
//    through node ownership (growth) and through the cost of buying neutrals.
//  * Therefore: buy growth cheaply (neutrals with high g / low defence),
//    take enemy nodes whenever a strike can win (differential-free, 2g swing),
//    and never feed troops piecemeal into a defended node.
//  * Keep troops flowing toward the front; strike from the closest source.
#include "engine.hpp"
#include <vector>
#include <algorithm>
#include <cstring>
#include <cmath>
#include <cstdint>

namespace {

constexpr int MAXN = 24;
constexpr int H = 21;          // arrival offsets 0..20 (max distance 20)

int N = 0, TURN = 1, RREM = 0;
int DIST[MAXN][MAXN];
int G[MAXN], OW[MAXN], TR[MAXN];

struct FL { int owner, troops, to, tl; };
FL FLTS[700];
int NF = 0;

int myArr[MAXN][H], enArr[MAXN][H];
int spare[MAXN];

struct Par {
    double gar_frac      = 0.45;   // garrison as fraction of distance-weighted enemy troops
    int    gar_cap       = 150;
    double reinf_w       = 0.75;   // weight of potential enemy reinforcement when sizing a strike
    double margin_frac   = 0.12;   // strike margin over projected defence (enemy nodes)
    int    margin_min    = 2;
    double deny          = 0.4;    // denial bonus for contested neutrals
    double dist_disc     = 0.93;   // per-turn discount of a target's value
    double score_cut     = 0.70;   // unused
    int    save_turns    = 3;      // turns of accumulation worth waiting for a better target
    double save_ratio    = 1.25;   // wait only if the postponed strike is clearly better
    double enemy_mult    = 1.5;    // extra weight on enemy-node captures
    double def_use_frac  = 0.65;   // max share of spare troops usable for defence
    double hold_mult     = 0.8;    // garrison left behind on a captured node
    int    hold_cap      = 40;
    int    stage_hyst    = 2;      // hysteresis bonus for keeping the staging node
    int    flow_off      = 0;      // 1 = disable the flow phase (experiment)
    int    cap_on        = 0;      // cap the staging hoard
    int    chip_on       = 0;      // take neutrals piecemeal
    int    min_gar       = 0;      // never leave a node completely empty
    double neutral_w     = 0.5;    // weight of neutrals when picking the staging node
};
Par P;
int g_stage = -1;
int grudge[MAXN];
int g_prev_arr[MAXN];
int g_prev_own[MAXN];
bool g_have_prev = false;

inline int threat_w(int d) {
    if (d <= 3) return 100;
    if (d <= 6) return 55;
    if (d <= 10) return 22;
    return 8;
}

// troops worth keeping at node j so that a raid cannot take it cheaply
int garrison_need(int j) {
    double t = 0;
    int mind = 99;
    for (int e = 0; e < N; ++e) if (OW[e] == 2) {
        int d = DIST[e][j];
        if (d < mind) mind = d;
        t += TR[e] * threat_w(d) * (1.0 / 100.0);
    }
    if (mind == 99) return 0;
    int g = (int)(t * P.gar_frac) - G[j] * (mind - 1);
    if (g < 0) g = 0;
    if (g > P.gar_cap) g = P.gar_cap;
    return g;
}

// Project node j forward using the fleets already in flight.
// capture_off: first offset at which j becomes ours (-1 if never)
// fall_off:    first offset at which we lose it (-1 if never)
// deficit:     enemy surplus at the moment we lose it
struct Proj { int capture_off, fall_off, deficit; };

Proj proj_node(int j) {
    Proj p{-1, -1, 0};
    int own = OW[j], cur = TR[j];
    for (int k = 0; k < H; ++k) {
        if (own) cur += G[j];
        int my = (own == 1 ? cur : 0) + myArr[j][k];
        int en = (own == 2 ? cur : 0) + enArr[j][k];
        int nt = (own == 0 ? cur : 0);
        if (my == 0 && en == 0 && nt == 0) continue;
        int sum[3] = {nt, my, en};
        bool part[3] = {own == 0, own == 1 || my > 0, own == 2 || en > 0};
        int ord[3], cnt = 0;
        for (int s = 0; s < 3; ++s) if (part[s]) ord[cnt++] = s;
        for (int x = 1; x < cnt; ++x) { int y = x; while (y > 0 && sum[ord[y-1]] < sum[ord[y]]) { std::swap(ord[y-1], ord[y]); --y; } }
        int top = sum[ord[0]], second = cnt > 1 ? sum[ord[1]] : 0;
        if (cnt > 1 && top == second) { cur = 0; continue; }   // tie: owner unchanged, troops 0
        int old = own;
        own = ord[0];
        cur = top - second;
        if (own == 1 && old != 1 && p.capture_off < 0) p.capture_off = k;
        if (own != 1 && old == 1) { p.fall_off = k; p.deficit = (own == 0 ? nt : en) - my; return p; }
    }
    return p;
}

// how much of a node's troops can plausibly be committed to a fight d steps away
inline double reach_w(int d) {
    if (d <= 3) return 1.0;
    if (d <= 6) return 0.7;
    if (d <= 10) return 0.35;
    return 0.12;
}

// defence of node j at the moment a strike launched now would arrive (offset o)
int defense_req(int j, int o) {
    int cur = TR[j] + (OW[j] == 2 ? G[j] * (o + 1) : 0);
    for (int k = 0; k < o; ++k) { cur += enArr[j][k]; cur -= myArr[j][k]; }
    if (cur < 0) cur = 0;
    if (OW[j] == 2) {
        double pot = 0;
        for (int e = 0; e < N; ++e) if (OW[e] == 2 && e != j && DIST[e][j] <= o + 1)
            pot += std::max(0, TR[e] - 3) * reach_w(DIST[e][j]);
        cur += (int)(pot * P.reinf_w);
        if (grudge[j] > 0) cur += (int)(cur * 0.25 * grudge[j]);
    }
    return cur;
}

// earliest offset at which the enemy could land troops on j (launched now)
int enemy_reach(int j) {
    int best = 99;
    for (int e = 0; e < N; ++e) if (OW[e] == 2) best = std::min(best, DIST[e][j] - 1);
    return best;
}

double target_value(int j, int o) {
    int R = RREM - o;
    if (R <= 0) return 0;
    double disc = std::pow(P.dist_disc, (double)o);
    if (OW[j] == 2) return P.enemy_mult * 2.0 * G[j] * R * disc;
    double v = ((double)G[j] * R - TR[j]) * disc;
    if (v <= 0) return 0;
    // denial only counts when we actually win the race to the node
    int er = enemy_reach(j);
    if (o <= er) v += P.deny * G[j] * R * disc;
    return v;
}

// staging node: the owned node from which the most valuable targets are closest.
// w[j] is the value weight of target j (already score-scaled).
int choose_staging(const double* w) {
    int best = -1;
    double bestv = 1e18;
    for (int i = 0; i < N; ++i) if (OW[i] == 1) {
        double v = 0;
        for (int j = 0; j < N; ++j) if (w[j] > 0) v += w[j] * DIST[i][j];
        v -= 4.0 * G[i];
        if (i == g_stage) v *= 0.85;
        if (v < bestv) { bestv = v; best = i; }
    }
    return best;
}

} // namespace

std::vector<Order> decide(const State& s) {
    N = (int)s.nodes.size();
    TURN = s.turn;
    RREM = s.max_turns - TURN;
    std::vector<Order> out;
    if (RREM <= 0) return out;

    for (int i = 0; i < N; ++i) {
        G[i] = s.nodes[i].growth;
        OW[i] = s.nodes[i].owner;
        TR[i] = s.nodes[i].troops;
        for (int j = 0; j < N; ++j) DIST[i][j] = s.dist[i][j];
    }
    NF = 0;
    for (const auto& f : s.fleets) if (NF < 700)
        FLTS[NF++] = {f.owner, f.troops, f.to, f.turns_left};

    memset(myArr, 0, sizeof(myArr));
    memset(enArr, 0, sizeof(enArr));
    for (int k = 0; k < NF; ++k) {
        int o = FLTS[k].tl - 1;
        if (o < 0 || o >= H) continue;
        if (FLTS[k].owner == 1) myArr[FLTS[k].to][o] += FLTS[k].troops;
        else enArr[FLTS[k].to][o] += FLTS[k].troops;
    }

    // remember which attacks failed: troops landed but the node never became ours
    if (g_have_prev) {
        for (int j = 0; j < N; ++j) {
            if (OW[j] == 1) grudge[j] = 0;
            else if (g_prev_own[j] == 2 && g_prev_arr[j] > 0 && OW[j] == 2) grudge[j] = std::min(6, grudge[j] + 1);
            else if (grudge[j] > 0) --grudge[j];
        }
    }
    for (int j = 0; j < N; ++j) { g_prev_arr[j] = myArr[j][0]; g_prev_own[j] = OW[j]; }
    g_have_prev = true;

    int myCount = 0;
    for (int i = 0; i < N; ++i) if (OW[i] == 1) ++myCount;
    if (myCount == 0) return out;

    // garrison & spare
    long totalSpare = 0;
    for (int i = 0; i < N; ++i) {
        spare[i] = 0;
        if (OW[i] == 1) {
            spare[i] = std::max(0, TR[i] - std::max(garrison_need(i), P.min_gar));
            totalSpare += spare[i];
        }
    }

    // ---------------- defence against known inbound fleets ----------------
    struct Thr { int j, off, deficit; double val; };
    std::vector<Thr> thrs;
    for (int j = 0; j < N; ++j) if (OW[j] == 1) {
        int cur = TR[j], fall = -1, def = 0;
        for (int o = 0; o < H; ++o) {
            cur += G[j];
            int mine = cur + myArr[j][o];
            int enem = enArr[j][o];
            if (mine == 0 && enem == 0) continue;
            if (enem > mine) { fall = o; def = enem - mine; break; }
            cur = (enem == mine) ? 0 : mine - enem;
        }
        if (fall >= 0 && def > 0) {
            thrs.push_back({j, fall, def, (double)G[j] * (RREM - fall) + TR[j]});
        }
    }
    std::sort(thrs.begin(), thrs.end(), [](const Thr& a, const Thr& b) { return a.val > b.val; });
    long defBudget = (long)(totalSpare * P.def_use_frac);
    long defUsed = 0;
    for (const Thr& t : thrs) {
        if (defUsed >= defBudget) break;
        int need = t.deficit;
        for (int d = 1; d <= t.off + 1 && need > 0; ++d) {
            for (int i = 0; i < N && need > 0; ++i) {
                if (OW[i] != 1 || i == t.j || DIST[i][t.j] != d || spare[i] <= 0) continue;
                int take = std::min(spare[i], need);
                if (defUsed + take > defBudget) take = (int)(defBudget - defUsed);
                if (take <= 0) break;
                out.push_back({i, t.j, take});
                spare[i] -= take;
                need -= take;
                defUsed += take;
            }
        }
    }

    // ---------------- strikes: enemy nodes and neutrals ----------------
    int extra[MAXN];
    memset(extra, 0, sizeof(extra));      // troops allocated this turn, per target

    struct Cand { double score; int j, d, need; };
    std::vector<Cand> cands;
    for (int j = 0; j < N; ++j) {
        if (OW[j] == 1) continue;
        if (OW[j] == 0 && enemy_reach(j) < 0) continue;
        Proj pj = proj_node(j);
        for (int d = 1; d <= 20; ++d) {
            int o = d - 1;
            if (o >= RREM) break;
            // fleets already in flight will take this node: nothing more to do
            if (pj.capture_off >= 0 && pj.capture_off <= o) continue;
            int avail = 0;
            for (int i = 0; i < N; ++i) if (OW[i] == 1 && DIST[i][j] == d) avail += spare[i];
            if (avail <= 0) continue;
            // a neutral the enemy reaches first is not ours to take
            if (OW[j] == 0 && o > enemy_reach(j)) continue;
            int base = defense_req(j, o);
            int marg = (OW[j] == 2) ? std::max(P.margin_min, (int)(base * P.margin_frac)) : 1;
            int hold = std::min((int)(garrison_need(j) * P.hold_mult), P.hold_cap);
            int need = base + 1 + marg + hold - myArr[j][o] - extra[j];
            if (need <= 0) continue;
            double val = target_value(j, o);
            if (val <= 0) continue;
            // keep unreachable-but-close targets: they set the aspiration level
            cands.push_back({val / (double)(base + 1 + marg), j, d, need});
        }
    }
    std::sort(cands.begin(), cands.end(), [](const Cand& a, const Cand& b) { return a.score > b.score; });

    long myGrowth = 0;
    for (int i = 0; i < N; ++i) if (OW[i] == 1) myGrowth += G[i];

    // pass 1: best strike we can launch now, and best one worth waiting for
    double bestExec = 0.0, bestSave = 0.0;
    for (const Cand& c : cands) {
        int o = c.d - 1, j = c.j;
        int base = defense_req(j, o);
        int marg = (OW[j] == 2) ? std::max(P.margin_min, (int)(base * P.margin_frac)) : 1;
        int hold = std::min((int)(garrison_need(j) * P.hold_mult), P.hold_cap);
        int need = base + 1 + marg + hold - myArr[j][o] - extra[j];
        if (need <= 0) continue;
        int avail = 0;
        for (int i = 0; i < N; ++i) if (OW[i] == 1 && DIST[i][j] == c.d) avail += spare[i];
        if (avail >= need) bestExec = std::max(bestExec, c.score);
        else if (avail + myGrowth * P.save_turns >= need) bestSave = std::max(bestSave, c.score);
    }
    bool saving = bestSave > bestExec * P.save_ratio;
    for (const Cand& c : cands) {
        if (saving) break;
        // spend only on targets comparable to the best one we can actually take
        if (c.score < P.score_cut * bestExec) break;
        int j = c.j, d = c.d, o = d - 1;
        int base = defense_req(j, o);
        int marg = (OW[j] == 2) ? std::max(P.margin_min, (int)(base * P.margin_frac)) : 1;
        int hold = std::min((int)(garrison_need(j) * P.hold_mult), P.hold_cap);
        int need = base + 1 + marg + hold - myArr[j][o] - extra[j];
        if (need <= 0) continue;
        // a couple of extra troops on top of an existing strike achieve nothing
        if (need < 4 && (myArr[j][o] > 0 || extra[j] > 0)) continue;
        int avail = 0;
        for (int i = 0; i < N; ++i) if (OW[i] == 1 && DIST[i][j] == d) avail += spare[i];
        if (avail < need) continue;
        for (int i = 0; i < N; ++i) if (OW[i] == 1 && DIST[i][j] == d) avail += spare[i];
        if (avail < need) continue;
        // take from the richest sources first
        while (need > 0) {
            int best = -1, bv = 0;
            for (int i = 0; i < N; ++i)
                if (OW[i] == 1 && DIST[i][j] == d && spare[i] > bv) { bv = spare[i]; best = i; }
            if (best < 0) break;
            int take = std::min(spare[best], need);
            out.push_back({best, j, take});
            spare[best] -= take;
            extra[j] += take;
            need -= take;
        }
    }

    // ---------------- chipping: take neutrals piecemeal from every node ----------------
    if (P.chip_on) {
        for (int j = 0; j < N; ++j) {
            if (OW[j] != 0) continue;
            int committed = extra[j];
            for (int k = 0; k < H; ++k) committed += myArr[j][k];
            int remaining = TR[j] + 2 - committed;
            if (remaining <= 0) continue;
            int myd = 99;
            for (int i = 0; i < N; ++i) if (OW[i] == 1 && spare[i] > 0) myd = std::min(myd, DIST[i][j]);
            if (myd > 90) continue;
            if (myd > enemy_reach(j)) continue;         // the enemy would win the race
            int R = RREM - (myd - 1);
            if (R <= 0) continue;
            if ((double)G[j] * R * std::pow(P.dist_disc, (double)(myd - 1)) - TR[j] <= 0) continue;
            for (int d = myd; d <= 20 && remaining > 0; ++d) {
                for (int i = 0; i < N && remaining > 0; ++i) {
                    if (OW[i] != 1 || DIST[i][j] != d || spare[i] <= 0) continue;
                    int take = std::min(spare[i], remaining);
                    out.push_back({i, j, take});
                    spare[i] -= take;
                    remaining -= take;
                }
            }
        }
    }

    // ---------------- flow leftovers toward the front ----------------
    if (myCount > 0) {
        static double w[MAXN];
        for (int j = 0; j < N; ++j) {
            w[j] = 0;
            if (OW[j] == 2) w[j] = (double)(G[j] + 1) * (1.0 + TR[j] / 60.0);
            else if (OW[j] == 0) {
                int dmin = 99;
                for (int i = 0; i < N; ++i) if (OW[i] == 1) dmin = std::min(dmin, DIST[i][j]);
                if (dmin < 90) {
                    double v = target_value(j, dmin - 1);
                    if (v > 0) w[j] = P.neutral_w * v / (double)(TR[j] + 1);
                }
            }
        }
        int stage = choose_staging(w);
        // never let the staging node hoard more than the next strike needs
        int cap = 0;
        for (const Cand& c : cands) if (c.score >= P.score_cut * bestExec) cap = std::max(cap, c.need);
        cap = P.cap_on ? (cap + cap / 4 + 10) : 100000;
        int held = spare[stage];
        for (int k = 0; k < H; ++k) held += myArr[stage][k];
        if (stage >= 0) {
            g_stage = stage;
            for (int i = 0; i < N; ++i) {
                if (OW[i] != 1 || i == stage || spare[i] <= 0) continue;
                int room = cap - held;
                if (room <= 0) break;
                if (P.flow_off) break;
                int take = std::min(spare[i], room);
                out.push_back({i, stage, take});
                spare[i] -= take;
                held += take;
            }
        }
    }
    return out;
}
