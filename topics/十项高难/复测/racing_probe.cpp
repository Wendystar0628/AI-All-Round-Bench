// 双艇专用固定工作量。只调用公开物理接口，不读取答卷、对手或计分赛道。
#include "racing.hpp"
#include <algorithm>
#include <array>
#include <cstdio>
#include <cstdlib>
#include <immintrin.h>
#include <sched.h>
#include <string>
#include <time.h>

namespace {
using namespace racing;
using U64 = std::uint64_t;

U64 nanos(clockid_t id) {
    timespec t{};
    if (clock_gettime(id, &t)) std::exit(2);
    return U64(t.tv_sec) * 1000000000 + t.tv_nsec;
}

struct Stream {
    std::uint32_t x;
    int draw(int n) {
        x = x * 1664525u + 1013904223u;
        return int((U64(x) * n) >> 32);
    }
};

struct Trace {
    U64 count = 0, check = 1;
    void add(long long value) {
        check = (check ^ U64(value)) * 1099511628211ull;
        ++count;
    }
    void record(const Game& g) {
        for (const auto& p : g.pods)
            add(static_cast<long long>(p.p.x + p.p.y * 65536 + p.v.x * 13 + p.v.y * 17 + p.next));
    }
};

Move command(const Game& g, int i, Stream& rng) {
    const Pod& p = g.pods[i];
    Point dest = g.cps[p.next % g.count];
    if (i % 2) dest = g.pods[(i + 1) % PODS].p;
    dest.x += rng.draw(1501) - 750 - p.v.x * 2;
    dest.y += rng.draw(1501) - 750 - p.v.y * 2;
    return {dest, 100 + rng.draw(101), false, false};
}

void simulate(Game& g, Stream& rng) {
    Move actions[PODS];
    for (int i = 0; i < PODS; ++i) actions[i] = command(g, i, rng);
    step(g, actions);
}

// 确定性构造的 32 → 64 → 8 浮点网络，测对手的特征提取和小批量推断。
// 仅代表计算形状，权重与参赛程序无关。
struct Network {
    alignas(32) float w[32][64], out[64][8];
    explicit Network(Stream& rng) {
        for (auto& row : w) for (float& x : row) x = (rng.draw(17) - 8) / 64.f;
        for (auto& row : out) for (float& x : row) x = (rng.draw(17) - 8) / 64.f;
    }
    __attribute__((target("avx2,fma"), noinline))
    int value(const Game& g) const {
        __m256 hidden[8];
        for (auto& x : hidden) x = _mm256_setzero_ps();
        for (int i = 0; i < PODS; ++i) {
            const auto& p = g.pods[i];
            const auto& c = g.cps[p.next % g.count];
            const float f[8] = {float(p.p.x), float(p.p.y), float(p.v.x), float(p.v.y),
                                float(c.x - p.p.x), float(c.y - p.p.y),
                                float(p.next * 128), float(p.shield * 256)};
            for (int j = 0; j < 8; ++j) {
                const __m256 v = _mm256_set1_ps(f[j]);
                for (int k = 0; k < 8; ++k)
                    hidden[k] = _mm256_fmadd_ps(v, _mm256_load_ps(w[8*i+j] + 8*k), hidden[k]);
            }
        }
        __m256 result = _mm256_setzero_ps();
        for (int k = 0; k < 8; ++k) {
            alignas(32) float relu[8];
            _mm256_store_ps(relu, _mm256_max_ps(hidden[k], _mm256_setzero_ps()));
            for (int j = 0; j < 8; ++j)
                result = _mm256_fmadd_ps(_mm256_set1_ps(relu[j]), _mm256_load_ps(out[8*k+j]), result);
        }
        alignas(32) float scores[8];
        _mm256_store_ps(scores, result);
        return int(*std::max_element(scores, scores + 8));
    }
};

int utility(const Game& g) {
    int score = 0;
    for (int i = 0; i < PODS; ++i) {
        const auto& p = g.pods[i];
        const auto& c = g.cps[p.next % g.count];
        score += (i < 2 ? 1 : -1) * (p.next * 20000 - int(std::hypot(c.x - p.p.x, c.y - p.p.y)));
    }
    return score;
}

// 每层确切评估 4 × 8 个分支，保留 4 个。以生成次序打破并列。
void search(Game root, Stream& rng, const Network* net, Trace& trace) {
    std::array<Game, 4> beam{root, root, root, root};
    for (int depth = 0; depth < 6; ++depth) {
        std::array<Game, 32> next;
        std::array<std::pair<int,int>, 32> order;
        for (int i = 0; i < 32; ++i) {
            Game& g = next[i] = beam[i / 8];
            simulate(g, rng);
            const int score = utility(g) + (net ? net->value(g) : 0);
            order[i] = {-score, i};
            trace.add(score);
        }
        std::partial_sort(order.begin(), order.begin() + 4, order.end());
        for (int i = 0; i < 4; ++i) beam[i] = next[order[i].second];
    }
    trace.record(beam[0]);
}

Trace workload(const std::string& name, std::uint32_t seed, bool first, const Network& net) {
    Stream rng{seed};
    Trace result;
    const int batches = first ? 320 : 160;
    std::vector<Hit> hits;
    for (int n = 0; n < batches; ++n) {
        Game base = make_game(seed + n);
        if (!first) for (int t = 0; t < 7; ++t) simulate(base, rng);
        if (name == "physics") {
            for (int k = 0; k < 16; ++k) {
                Game g = base;
                for (int t = 0; t < 16; ++t) {
                    simulate(g, rng);
                    result.record(g);
                }
            }
        } else if (name == "collision") {
            // 两组相向行驶的异队艇，相距 1050–1450，每步恰有两次碰撞。
            for (int k = 0; k < 512; ++k) {
                Game g = base;
                for (int i = 0; i < PODS; ++i) {
                    Pod& p = g.pods[i];
                    p.p = {3500.0 + (i / 2) * (1050 + rng.draw(401)), 2100.0 + (i % 2) * 4600};
                    p.v = {(i < 2 ? 1.0 : -1.0) * (450 + rng.draw(101)), 0};
                    p.shield = rng.draw(5);
                }
                hits.clear();
                advance(g, &hits);
                if (hits.size() != 2) std::exit(3);
                result.record(g);
            }
        } else if (name == "trajectory") {
            for (int k = 0; k < 64; ++k) {
                Game g = base;
                Pod& p = g.pods[0];
                for (int t = 0; t < 16; ++t) {
                    apply(p, command(g, 0, rng), first && t == 0);
                    const Point old = p.p;
                    p.p = {nearest(old.x + p.v.x), nearest(old.y + p.v.y)};
                    if (crosses(old, p.p, g.cps[p.next % g.count])) ++p.next;
                    p.v = {std::trunc(p.v.x * FRICTION), std::trunc(p.v.y * FRICTION)};
                    result.add(static_cast<long long>(p.p.x + 65536 * p.p.y + p.next));
                }
            }
        } else if (name == "network") {
            for (int k = 0; k < 512; ++k) {
                base.pods[k % PODS].v.x = rng.draw(2001) - 1000;
                result.add(net.value(base));
            }
        } else if (name == "search" || name == "hybrid") {
            search(base, rng, name == "hybrid" ? &net : nullptr, result);
        } else {
            std::exit(4);
        }
    }
    return result;
}
}  // namespace

int main(int argc, char** argv) {
    if (argc != 4 || !__builtin_cpu_supports("avx2") || !__builtin_cpu_supports("fma")) return 5;
    const int cpu = sched_getcpu();
    const std::string kind = argv[1];
    const std::uint32_t seed = std::stoul(argv[2]);
    const U64 start = std::stoull(argv[3]);
    Stream weights{seed};
    const Network net(weights);
    // 首手从进程创建请求开始计墙钟，进程 CPU 累计值包含启动。稳态只计同进程的后续工作。
    const Trace first = workload(kind, seed, true, net);
    const U64 cpu1 = nanos(CLOCK_PROCESS_CPUTIME_ID), wall1 = nanos(CLOCK_MONOTONIC);
    const Trace step = workload(kind, seed ^ 0x924d19a3u, false, net);
    const U64 cpu2 = nanos(CLOCK_PROCESS_CPUTIME_ID), wall2 = nanos(CLOCK_MONOTONIC);
    if (cpu < 0 || cpu != sched_getcpu() || wall1 <= start || cpu2 <= cpu1 || wall2 <= wall1) return 6;
    auto output = [](Trace trace, U64 cpu_ns, U64 wall_ns) {
        std::printf(" %llu %llu %llu %llu", (unsigned long long)trace.count,
                    (unsigned long long)trace.check, (unsigned long long)cpu_ns,
                    (unsigned long long)wall_ns);
    };
    std::printf("%d", cpu);
    output(first, cpu1, wall1 - start);
    output(step, cpu2 - cpu1, wall2 - wall1);
    std::puts("");
}
