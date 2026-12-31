// Exact push distances for the 04 and 06 scoring oracle. Build with MinGW-w64.
// Tables are lower bounds only. Every accepted value has a full-board path.
#include <algorithm>
#include <array>
#include <cstdint>
#include <deque>
#include <fstream>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <vector>

using namespace std;
using U = uint64_t;
using Board = __uint128_t;
constexpr int INF = 1000000;

int first(Board b) {
    return U(b) ? __builtin_ctzll(U(b)) : 64 + __builtin_ctzll(U(b >> 64));
}
U mix(U k) {
    k ^= k >> 30;
    k *= 0xbf58476d1ce4e5b9ULL;
    k ^= k >> 27;
    k *= 0x94d049bb133111ebULL;
    return k ^ (k >> 31);
}
struct Hash {
    size_t operator()(Board a) const { return mix(U(a) ^ mix(U(a >> 64))); }
};

void putVarint(ostream &out, U n) {
    while (n >= 128) {
        out.put(char((n & 127) | 128));
        n >>= 7;
    }
    out.put(char(n));
}
U getVarint(istream &in) {
    U n = 0;
    for (int i = 0; i < 64; i += 7) {
        int x = in.get();
        if (x == EOF) throw runtime_error("truncated pattern");
        n |= U(x & 127) << i;
        if (x < 128) return n;
    }
    throw runtime_error("bad pattern encoding");
}

struct AbstractEdge {
    U from, to, stand;
    int weight;
};
struct Pattern {
    int k, shift, n, boxLimit;
    U mask, goal, adj[64]{}, index[128]{};
    vector<AbstractEdge> incoming[64], removed;
    vector<U> keys;
    vector<uint16_t> values;
    size_t mod;

    void read(int cells) {
        int count;
        cin >> k >> shift >> n >> boxLimit >> goal >> count;
        if (k < 1 || k > 55 || n >= 64 || n < k) throw runtime_error("bad pattern size");
        mask = (U(1) << k) - 1;
        for (int i = 0; i < n; ++i) cin >> adj[i];
        for (int i = 0; i < cells; ++i) cin >> index[i];
        while (count--) {
            AbstractEdge e;
            cin >> e.from >> e.to >> e.stand >> e.weight;
            if (e.weight < 0) throw runtime_error("negative projected cost");
            if (e.to) incoming[first(e.to)].push_back(e);
            else removed.push_back(e);
        }
    }

    U flood(U b, U p) const {
        U r = p;
        while (p) {
            U more = adj[first(p)] & ~(b | r);
            p = (p & (p - 1)) | more;
            r |= more;
        }
        return r;
    }

    // Reverse shortest paths with nonnegative integral weights. A label can
    // improve more than once. Stop only when no relaxation is pending.
    void build(const string &filename) const {
        unordered_map<U, int> dist;
        deque<U> queue;
        auto add = [&](U b, U p, int d, bool zero) {
            U key = (b << 6) | first(flood(b, p));
            auto [it, fresh] = dist.emplace(key, d);
            if (!fresh && d >= it->second) return;
            it->second = d;
            if (zero) queue.push_front(key);
            else queue.push_back(key);
        };
        for (U todo = ((U(1) << n) - 1) ^ goal; todo;) {
            U r = flood(goal, todo & -todo);
            add(goal, r, 0, false);
            todo ^= r;
        }
        while (!queue.empty()) {
            U key = queue.front();
            queue.pop_front();
            U b = key >> 6, region = flood(b, U(1) << (key & 63));
            int d = dist.at(key);
            auto undo = [&](AbstractEdge e) {
                if (!(e.from & region)) return;
                U prev = (b ^ e.to) | (e.from & mask);
                if (!(e.stand & prev)) add(prev, e.stand, d + e.weight, e.weight == 0);
            };
            for (U v = b; v; v &= v - 1)
                for (auto e : incoming[first(v)]) undo(e);
            if (__builtin_popcountll(b) < boxLimit)
                for (auto e : removed) undo(e);
        }
        vector<pair<U, int>> rows(dist.begin(), dist.end());
        sort(rows.begin(), rows.end());
        ofstream out(filename, ios::binary);
        putVarint(out, rows.size());
        U previous = 0;
        for (auto [key, d] : rows) {
            if (d >= 65536) throw runtime_error("distance overflow");
            putVarint(out, key - previous);
            putVarint(out, d);
            previous = key;
        }
        out.close();
        if (!out) throw runtime_error("cannot write pattern");
        cout << rows.size() << '\n';
    }

    // Open addressing, with full keys checked on every lookup.
    size_t slot(U key) const {
        size_t i = mix(key) & mod;
        while (keys[i] && keys[i] != key + 1) i = (i + 1) & mod;
        return i;
    }
    void load(const string &filename) {
        ifstream f(filename, ios::binary);
        U size = getVarint(f), slots = 1;
        if (!size || size > 16000000) throw runtime_error("bad pattern count");
        while (slots * 10 < size * 14) slots *= 2;
        mod = slots - 1;
        keys.resize(slots);
        values.resize(slots);
        U key = 0;
        for (U i = 0; i < size; ++i) {
            key += getVarint(f);
            size_t j = slot(key);
            keys[j] = key + 1;
            values[j] = getVarint(f);
        }
    }
    int distance(Board boxes, int p) const {
        U b = (boxes >> shift) & mask;
        size_t j = slot((b << 6) | first(flood(b, index[p])));
        return keys[j] ? values[j] : INF;
    }
};

struct Edge { int x, y, stand, priority; };
struct Child { int rank, x, y, base; };
struct Query { int push, player, base, h; Board boxes; };
struct Link { int distance, x, y; };

struct Search {
    int n, k, count;
    Pattern tables[3];
    Board goal = 0, adj[128]{};
    vector<Edge> moves[128];
    int potential[128]{};
    // 2-way associative transposition cache. Drop collisions, never treat a
    // hash match alone as an equal board. The board uses at most 95+7 bits.
    vector<Board> seen;
    bool dominated(Board key, int budget) {
        if (seen.empty()) seen.resize(1 << 17);
        if (expanded == 50000 && seen.size() < (1u << 21)) seen.assign(1<<21,0);
        if (expanded == 800000 && seen.size() < (1u << 24)) seen.assign(1<<24,0);
        size_t index = Hash{}(key) & (seen.size()-2);
        Board entry = (key << 12) | (budget + 1);
        for (size_t j = index; j < index + 2; ++j) {
            if (seen[j] >> 12 == key) {
                if (seen[j] >= entry) return true;
                seen[j] = entry;
                return false;
            }
        }
        seen[index + ((seen[index] & 4095) > (seen[index+1] & 4095))] = entry;
        return false;
    }
    unordered_map<Board, Link, Hash> optimal;
    uint64_t expanded = 0;

    void read(const string &prefix, bool build) {
        cin >> n >> k >> count;
        if (n > 108 || k > n || count < 1 || count > 3) throw runtime_error("bad board size");
        for (int i = 0; i < count; ++i) {
            tables[i].read(n);
            string filename = prefix + to_string(i) + ".pdb";
            if (build) tables[i].build(filename);
            else tables[i].load(filename);
        }
        if (build) return;
        for (int i = 0; i < k; ++i) cin >> potential[i];
        int m;
        cin >> m;
        while (m--) { int x; cin >> x; goal |= Board(1) << x; }
        cin >> m;
        while (m--) { int x, y; cin >> x >> y; adj[x] |= Board(1) << y; }
        cin >> m;
        while (m--) {
            Edge e;
            cin >> e.x >> e.y >> e.stand >> e.priority;
            moves[e.x].push_back(e);
        }
    }

    Board flood(Board b, int p) const {
        Board v = Board(1) << p, r = v;
        while (v) {
            Board more = adj[first(v)] & ~(b | r);
            v = (v & (v - 1)) | more;
            r |= more;
        }
        return r;
    }
    int lower(Board b, int p, int base) const {
        for (int i = 0; i < count; ++i) {
            int h = tables[i].distance(b, p);
            if (h == INF) return INF;
            base += h;
        }
        return max(0, base);
    }
    int phi(Board b) const {
        int v = 0;
        for (; b; b &= b - 1) v += potential[first(b)];
        return v;
    }

    // IDA*. A state is dominated only by the very same box set and player
    // component visited with at least as much budget. Eviction costs time only.
    int dfs(Board b, int p, int base, int budget) {
        if (b == goal) return 0;
        Board reach = flood(b, p);
        Board key = (b << 7) | first(reach);
        auto cached = optimal.find(key);
        if (cached != optimal.end())
            return cached->second.distance <= budget ? cached->second.distance : INF;
        if (dominated(key, budget)) return INF;
        ++expanded;
        Child next[64];
        int length = 0;
        for (Board q = b; q; q &= q - 1) {
            int x = first(q);
            for (auto e : moves[x]) {
                if (!(reach & (Board(1) << e.stand)) || (b & (Board(1) << e.y))) continue;
                Board nb = b ^ (Board(1) << x) ^ (Board(1) << e.y);
                int nc = base - potential[x] + potential[e.y];
                int h = lower(nb, x, nc);
                if (h >= budget) continue;
                if (length == 64) throw runtime_error("too many pushes");
                next[length++] = {e.priority + 10000 * (h + 1 - budget), x, e.y, nc};
            }
        }
        sort(next, next + length, [](const Child &a, const Child &b){return a.rank < b.rank;});
        for (int i = 0; i < length; ++i) {
            auto [rank, x, y, nc] = next[i];
            int d = dfs(b ^ (Board(1) << x) ^ (Board(1) << y), x, nc, budget - 1);
            if (d != INF) {
                optimal[key] = {d + 1, x, y};
                return d + 1;
            }
        }
        return INF;
    }

    void process(bool trace) {
        int best, total;
        cin >> best >> total;
        if (best < 0 || best > 512) throw runtime_error("bad record");
        vector<Query> jobs;
        for (int t = 0; t < total; ++t) {
            int i, p, boxes;
            cin >> i >> p >> boxes;
            Board b = 0;
            while (boxes--) { int x; cin >> x; b |= Board(1) << x; }
            int v = phi(b) - phi(goal);
            jobs.push_back({i, p, v, lower(b, p, v), b});
        }
        // To score a final submission it suffices to prove the minimum over
        // its prefixes. For diagnostics, keep the original chronological order.
        if (!trace) stable_sort(jobs.begin(), jobs.end(), [](const Query &a, const Query &b){
            return a.h < b.h || (a.h == b.h && a.push > b.push);
        });
        auto attempt = [&](const Query &q, int limit) {
            int d = dfs(q.boxes, q.player, q.base, limit);
            if (d == INF) return false;
            if (d != limit) throw runtime_error("lower bound mismatch");
            best = d;
            cout << q.push << " " << d << " " << q.h << " " << expanded;
            Board b = q.boxes;
            int p = q.player;
            for (int i = 0; i < d; ++i) {
                auto link = optimal.at((b << 7) | first(flood(b, p)));
                cout << " " << link.x << " " << link.y;
                b ^= (Board(1) << link.x) ^ (Board(1) << link.y);
                p = link.x;
            }
            if (b != goal) throw runtime_error("invalid proof");
            cout << endl;
            return true;
        };
        if (trace) {
            for (const auto &q : jobs) {
                if (q.h >= best) continue;
                seen.clear();
                expanded = 0;
                for (int limit = q.h; limit < best; ++limit)
                    if (attempt(q, limit)) break;
            }
        } else if (!jobs.empty()) {
            // Multi-source iterative deepening. All submitted prefixes have
            // initial cost zero. No one prefix has to be completely solved
            // before a better, cheaper certificate from another is considered.
            for (int limit = jobs.front().h; limit < best; ++limit) {
                for (const auto &q : jobs) {
                    if (q.h > limit || attempt(q, limit)) break;
                }
            }
        }
        cout << "DONE " << best << endl;
    }
};

int main(int argc, char** argv) {
    try {
        if (argc != 3) return 2;
        cin.exceptions(ios::failbit | ios::badbit);
        string mode = argv[1];
        Search engine;
        engine.read(argv[2], mode == "build");
        if (mode != "build") engine.process(mode == "trace");
        return 0;
    } catch (const exception &e) {
        cerr << e.what() << endl;
        return 1;
    }
}
