#include "engine.hpp"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <vector>

namespace botimpl {

constexpr int MN = 24;
constexpr int RING = 32;
constexpr int MH = 40;
constexpr int AH = MH + 24;

struct Params {
    int H = 24;               // planning horizon
    int valueWindow = 50;     // turns of growth credited for a capture
    int reserveWindow = 22;   // how far ahead the home reserve looks
    double resE = 0.0;        // reserve: weight of enemy potential
    double resM = 0.8;        // reserve: weight of friendly support
    double respE = 0.35;      // extra ships against enemy planets
    double respN = 0.0;       // extra ships against neutrals
    double holdE = 1.0;
    double holdM = 1.0;
    int holdWindow = 8;
    double kT = 1.0;
    double k0 = 5.0;
    double minScore = 0.05;
    int feasibleTries = 6;
    double feed = 1.0;        // fraction of spare ships pushed forward
    double feedLambda = 0.5;
    int feedMode = 0;         // how "closeness to the enemy" is measured
    int feedSlack = 0;        // extra travel distance allowed for a forwarding hop
    int srcMode = 0;          // order in which mission sources are used
    double holdBias = 0.0;    // additive tolerance of the hold test
};

struct Game {
    int n = 0, maxTurn = 200;
    int dist[MN][MN];
    int growth[MN];
    int near[MN][MN];  // other planets sorted by distance
    void build() {
        for (int i = 0; i < n; ++i) {
            int c = 0;
            for (int j = 0; j < n; ++j) near[i][c++] = j;
            std::stable_sort(near[i], near[i] + n, [&](int a, int b) { return dist[i][a] < dist[i][b]; });
        }
    }
};

// owner: 0 neutral, 1 side one, 2 side two
struct World {
    int turn = 1;
    int owner[MN];
    int ships[MN];
    int inc[RING][MN][2];
};

inline void fight(int& o, int& s, int a1, int a2) {
    int g0 = 0, g1 = a1, g2 = a2;
    if (o == 0) g0 = s;
    else if (o == 1) g1 += s;
    else g2 += s;
    int top, sec, who;
    if (g1 > g0) { top = g1; who = 1; sec = g0; }
    else { top = g0; who = 0; sec = g1; }
    if (g2 > top) { sec = top; top = g2; who = 2; }
    else if (g2 > sec) sec = g2;
    if (top == sec) s = 0;
    else { o = who; s = top - sec; }
}

struct Planner {
    const Game* G = nullptr;
    Params P;
    int H = 0, V = 0, n = 0;

    int own0[MN], sh0[MN];
    int arr[MN][AH][2];
    int dep[MN][MH + 1];
    int ow[MN][MH + 1], sh[MN][MH + 1];
    int potE[MN][MH + 1], potM[MN][MH + 1];
    int spl[MN][MH + 1];

    struct Mission {
        int t = -1, T = 0, x = 0;
        double score = 0;
        int ns = 0;
        int src[MN], amt[MN];
    };

    std::vector<Order> out;

    void load(const World& w, int me) {
        n = G->n;
        int rem = G->maxTurn - w.turn + 1;
        H = std::min(P.H, rem);
        if (H < 1) H = 1;
        V = std::min(P.valueWindow, rem);
        if (V < H) V = H;
        std::memset(arr, 0, sizeof arr);
        std::memset(dep, 0, sizeof dep);
        for (int p = 0; p < n; ++p) {
            int o = w.owner[p];
            own0[p] = o == 0 ? 0 : (o == me ? 1 : 2);
            sh0[p] = w.ships[p];
            for (int k = 1; k <= 24; ++k) {
                const int* v = w.inc[(w.turn + k - 1) & (RING - 1)][p];
                arr[p][k][0] = v[me - 1];
                arr[p][k][1] = v[2 - me];
            }
        }
        out.clear();
    }

    void timeline(int p) {
        int o = own0[p];
        int s = sh0[p] - (o == 1 ? dep[p][0] : 0);
        int g = G->growth[p];
        ow[p][0] = o;
        sh[p][0] = s;
        for (int k = 1; k <= H; ++k) {
            if (o) s += g;
            int a = arr[p][k][0], b = arr[p][k][1];
            if (a | b) fight(o, s, a, b);
            if (o == 1 && dep[p][k]) s = std::max(0, s - dep[p][k]);
            ow[p][k] = o;
            sh[p][k] = s;
        }
    }

    void potential(int side, int (&pot)[MN][MH + 1]) {
        for (int p = 0; p < n; ++p) std::memset(pot[p], 0, sizeof(int) * (H + 1));
        for (int q = 0; q < n; ++q) {
            int mine[MH + 1];
            bool any = false;
            for (int j = 0; j <= H; ++j) {
                mine[j] = ow[q][j] == side ? sh[q][j] : 0;
                any |= mine[j] != 0;
            }
            if (!any) continue;
            for (int p = 0; p < n; ++p) {
                if (p == q) continue;
                int d = G->dist[q][p];
                int* dst = pot[p];
                for (int m = d; m <= H; ++m) dst[m] += mine[m - d];
            }
        }
    }

    void surplus(int q) {
        int suf = 1 << 29;
        for (int k = H; k >= 0; --k) {
            if (ow[q][k] != 1) {
                suf = 0;
            } else {
                int res = 0;
                if (k <= P.reserveWindow) {
                    double r = P.resE * potE[q][k] - P.resM * potM[q][k];
                    if (r > 0) res = (int)r;
                }
                suf = std::min(suf, sh[q][k] - res);
            }
            spl[q][k] = std::max(0, suf);
        }
    }

    // planets that will be lost anyway may be emptied before they fall
    void evacuate() {
        for (int q = 0; q < n; ++q) {
            if (own0[q] != 1) continue;
            int K = -1;
            for (int k = 1; k <= H; ++k)
                if (ow[q][k] != 1) { K = k; break; }
            if (K < 0) continue;
            int suf = 1 << 29;
            for (int k = K - 1; k >= 0; --k) {
                suf = std::min(suf, sh[q][k]);
                spl[q][k] = std::max(spl[q][k], suf);
            }
        }
    }

    void refresh() {
        potential(1, potM);
        potential(2, potE);
        for (int q = 0; q < n; ++q) surplus(q);
    }

    static int sgn(int o) { return o == 1 ? 1 : (o == 2 ? -1 : 0); }

    bool evaluate(int t, int T, Mission& m) {
        const int g = G->growth[t];
        int o = ow[t][T - 1], s = sh[t][T - 1];
        const int prevO = o;
        if (o) s += g;
        const int preShips = s;
        const int a = arr[t][T][0], b = arr[t][T][1];
        int mine = a + (o == 1 ? s : 0), en = b + (o == 2 ? s : 0), neu = o == 0 ? s : 0;
        int need;
        if (o == 1) need = std::max(0, en - mine);
        else need = std::max(0, std::max(en, neu) + 1 - mine);
        fight(o, s, a + need, b);
        if (o != 1) return false;
        if (dep[t][T]) s -= dep[t][T];
        int extra = 0;
        if (s < 0) { extra -= s; s = 0; }
        for (int k = T + 1; k <= H; ++k) {
            s += g + arr[t][k][0] - arr[t][k][1] - dep[t][k];
            if (s < 0) { extra -= s; s = 0; }
        }
        int x = need + extra;
        const bool capture = ow[t][T] != 1;
        if (x <= 0) return false;

        if (capture) {
            // possible reaction of the enemy
            int resp = 0;
            for (int e = 0; e < n; ++e) {
                if (e == t) continue;
                int d = G->dist[e][t];
                if (d <= T - 1 && ow[e][T - d] == 2) resp += sh[e][T - d];
            }
            const bool enemyOwned = prevO == 2 || b > 0;
            double w = enemyOwned ? P.respE : P.respN;
            int margin = (int)(w * resp);
            x += margin;
            s += margin;
        }

        // gather sources
        m.ns = 0;
        int got = 0;
        const int* order = P.srcMode == 0 ? G->near[t] : rearOrder;
        for (int i = 0; i < n && got < x; ++i) {
            int q = order[i];
            if (q == t) continue;
            int d = G->dist[q][t];
            if (d > T) continue;
            int j = T - d;
            int av = spl[q][j];
            if (av <= 0) continue;
            int take = std::min(av, x - got);
            m.src[m.ns] = q;
            m.amt[m.ns] = take;
            ++m.ns;
            got += take;
        }
        if (got < x) return false;

        const int baseO = ow[t][H];
        double delta = s - (double)sgn(baseO) * sh[t][H] - x + (double)(V - H) * g * (1 - sgn(baseO));
        if (delta <= 0) return false;

        if (capture) {
            int cost = prevO == 1 ? 0 : preShips;
            int last = std::min(H, T + P.holdWindow);
            for (int k = T; k <= last; ++k) {
                double threat = P.holdE * potE[t][k] - P.holdM * potM[t][k] + cost - g * (k - T);
                if (threat > P.holdBias) return false;
            }
        }

        double score = delta / (x + P.kT * T + P.k0);
        if (score < P.minScore) return false;
        m.t = t;
        m.T = T;
        m.x = x;
        m.score = score;
        return true;
    }

    void commit(const Mission& m) {
        for (int i = 0; i < m.ns; ++i) {
            int q = m.src[i];
            int d = G->dist[q][m.t];
            int j = m.T - d;
            dep[q][j] += m.amt[i];
            arr[m.t][m.T][0] += m.amt[i];
            if (j == 0) out.push_back({q, m.t, m.amt[i]});
        }
        for (int i = 0; i < m.ns; ++i) timeline(m.src[i]);
        timeline(m.t);
        refresh();
    }

    int rearOrder[MN];

    void missions(bool defenceOnly) {
        for (int iter = 0; iter < 40; ++iter) {
            Mission best, cur;
            for (int t = 0; t < n; ++t) {
                bool lost = false;
                for (int k = 0; k <= H; ++k)
                    if (ow[t][k] != 1) { lost = true; break; }
                if (!lost) continue;
                if (defenceOnly && own0[t] != 1) continue;
                int first = 1;
                while (first <= H && first < G->dist[G->near[t][1]][t]) ++first;
                int found = 0;
                for (int T = first; T <= H; ++T) {
                    if (!evaluate(t, T, cur)) continue;
                    if (cur.score > best.score) best = cur;
                    if (++found >= P.feasibleTries) break;
                }
            }
            if (best.t < 0) break;
            commit(best);
        }
    }

    bool computeFront(double* front) {
        int enemy[MN], ne = 0;
        for (int p = 0; p < n; ++p)
            if (ow[p][H] == 2 || own0[p] == 2) enemy[ne++] = p;
        if (!ne) return false;
        for (int p = 0; p < n; ++p) {
            int b1 = 1000, b2 = 1000;
            double sum = 0, wsum = 0;
            for (int i = 0; i < ne; ++i) {
                int e = enemy[i];
                if (e == p) continue;
                int d = G->dist[p][e];
                if (d < b1) { b2 = b1; b1 = d; }
                else if (d < b2) b2 = d;
                sum += (double)d * G->growth[e];
                wsum += G->growth[e];
            }
            if (b2 >= 1000) b2 = b1;
            if (P.feedMode == 1) front[p] = wsum > 0 ? sum / wsum : 0;
            else if (P.feedMode == 2) front[p] = 0.5 * (b1 + b2);
            else if (P.feedMode == 3) front[p] = wsum > 0 ? 0.5 * b1 + 0.5 * sum / wsum : b1;
            else front[p] = b1;
        }
        return true;
    }

    void feed() {
        double front[MN];
        if (!computeFront(front)) return;
        for (int q = 0; q < n; ++q) {
            if (own0[q] != 1) continue;
            int av = (int)(spl[q][0] * P.feed);
            if (av <= 0) continue;
            int target = -1;
            double bestCost = 1e18;
            for (int r = 0; r < n; ++r) {
                if (r == q) continue;
                int d = G->dist[q][r];
                if (d > H || ow[r][d] != 1 || ow[r][H] != 1) continue;
                if (front[r] >= front[q] || d >= front[q] + P.feedSlack) continue;
                double c = d + P.feedLambda * front[r];
                if (c < bestCost) { bestCost = c; target = r; }
            }
            if (target < 0) continue;
            out.push_back({q, target, av});
            dep[q][0] += av;
            arr[target][G->dist[q][target]][0] += av;
            timeline(q);
            timeline(target);
            refresh();
        }
    }

    // sources far from the enemy first
    void buildRearOrder() {
        double front[MN];
        if (!computeFront(front)) std::fill(front, front + n, 0.0);
        for (int i = 0; i < n; ++i) rearOrder[i] = i;
        std::stable_sort(rearOrder, rearOrder + n, [&](int a, int b) { return front[a] > front[b]; });
    }

    const std::vector<Order>& plan(const World& w, int me) {
        load(w, me);
        for (int p = 0; p < n; ++p) timeline(p);
        refresh();
        if (P.srcMode) buildRearOrder();
        missions(true);
        evacuate();
        missions(false);
        feed();
        return out;
    }
};

struct Bot {
    Game game;
    World world;
    Planner planner;
    Params params;
    bool ready = false;

    void init(const State& s) {
        game.n = (int)s.nodes.size();
        game.maxTurn = s.max_turns;
        for (int i = 0; i < game.n; ++i) {
            game.growth[i] = s.nodes[i].growth;
            for (int j = 0; j < game.n; ++j) game.dist[i][j] = s.dist[i][j];
        }
        game.build();
        ready = true;
    }

    void load(const State& s) {
        std::memset(&world, 0, sizeof world);
        world.turn = s.turn;
        for (int i = 0; i < game.n; ++i) {
            world.owner[i] = s.nodes[i].owner;
            world.ships[i] = s.nodes[i].troops;
        }
        for (const auto& f : s.fleets)
            if (f.turns_left >= 1 && f.turns_left < RING)
                world.inc[(s.turn + f.turns_left - 1) & (RING - 1)][f.to][f.owner - 1] += f.troops;
    }

    std::vector<Order> act(const State& s) {
        if (!ready) init(s);
        load(s);
        planner.G = &game;
        planner.P = params;
        return planner.plan(world, 1);
    }
};

}  // namespace botimpl

std::vector<Order> decide(const State& s) {
    static botimpl::Bot bot;
    return bot.act(s);
}
