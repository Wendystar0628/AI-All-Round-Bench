// 双艇竞速物理引擎。裁判使用同一份文件，答卷可以直接引用。
// 数值与结算顺序取自 robostac/coders-strike-back-referee，许可证见 LICENSES.txt。
#pragma once
#include <cmath>
#include <cstdint>
#include <utility>
#include <vector>

namespace racing {

constexpr int WIDTH = 16000, HEIGHT = 9000;
constexpr int PODS = 4, MAX_CPS = 6, LAPS = 3, MAX_TURNS = 500, TIMEOUT = 100;
constexpr double POD_RADIUS = 400, CP_RADIUS = 600, FRICTION = 0.85, MIN_IMPULSE = 120;
constexpr int MAX_THRUST = 200, BOOST_THRUST = 650, SHIELD_TURNS = 4;
constexpr double PI = 3.14159265358979323846, MAX_ROTATE = 18 * PI / 180;

struct Point { double x = 0, y = 0; };

// 一艘艇本回合的动作。boost 和 shield 为真时忽略 thrust。
struct Move {
    Point target;
    int thrust = 0;
    bool boost = false, shield = false;
};

struct Pod {
    Point p, v;
    double angle = 0;      // 弧度，正东为 0，正南为 PI / 2。裁判内部不取整
    int next = 1;          // 起跑后的累计序号，编号为 next % 检查点数
    int shield = 0;        // 开启当回合为 4，每回合结束减 1，大于 0 时不能加速
    bool boosted = false;  // 冲刺已用掉
    bool finished = false;
};

// 碰撞记录，只供回放使用。
struct Hit { int a, b; Point at; double impulse; };

struct Game {
    int count = 0;                      // 检查点数
    Point cps[MAX_CPS];
    Pod pods[PODS];                     // 0、1 号属先手方，2、3 号属后手方
    int timer[2] = {TIMEOUT, TIMEOUT};  // 双方的超时计数
    int turn = 0;                       // 已结算的回合数
    int winner = -1;                    // 0 先手方，1 后手方，-1 未分胜负
};

inline const std::vector<std::vector<Point>>& layouts() {
    static const std::vector<std::vector<Point>> all = {
        {{12460, 1350}, {10540, 5980}, {3580, 5180}, {13580, 7600}},
        {{3600, 5280}, {13840, 5080}, {10680, 2280}, {8700, 7460}, {7200, 2160}},
        {{4560, 2180}, {7350, 4940}, {3320, 7230}, {14580, 7700}, {10560, 5060}, {13100, 2320}},
        {{5010, 5260}, {11480, 6080}, {9100, 1840}},
        {{14660, 1410}, {3450, 7220}, {9420, 7240}, {5970, 4240}},
        {{3640, 4420}, {8000, 7900}, {13300, 5540}, {9560, 1400}},
        {{4100, 7420}, {13500, 2340}, {12940, 7220}, {5640, 2580}},
        {{14520, 7780}, {6320, 4290}, {7800, 860}, {7660, 5970}, {3140, 7540}, {9520, 4380}},
        {{10040, 5970}, {13920, 1940}, {8020, 3260}, {2670, 7020}},
        {{7500, 6940}, {6000, 5360}, {11300, 2820}},
        {{4060, 4660}, {13040, 1900}, {6560, 7840}, {7480, 1360}, {12700, 7100}},
        {{3020, 5190}, {6280, 7760}, {14100, 7760}, {13880, 1220}, {10240, 4920}, {6100, 2200}},
        {{10323, 3366}, {11203, 5425}, {7259, 6656}, {5425, 2838}}};
    return all;
}

inline double nearest(double x) { return std::floor(x + 0.5); }

// 按给定检查点摆好四艘艇。
inline Game setup(const std::vector<Point>& cps) {
    Game g;
    g.count = static_cast<int>(cps.size());
    for (int i = 0; i < g.count; ++i) g.cps[i] = cps[i];
    const double dx = cps[1].x - cps[0].x, dy = cps[1].y - cps[0].y, d = std::sqrt(dx * dx + dy * dy);
    const double side[PODS] = {500, -500, 1500, -1500};
    for (int i = 0; i < PODS; ++i)
        g.pods[i].p = {nearest(cps[0].x + dy / d * side[i]), nearest(cps[0].y - dx / d * side[i])};
    return g;
}

// 由种子生成赛道。练习和正式比赛都用这个函数。
inline Game make_game(std::uint64_t seed) {
    auto below = [&seed](int n) {  // splitmix64
        std::uint64_t z = (seed += 0x9E3779B97F4A7C15ull);
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
        return static_cast<int>((z ^ (z >> 31)) % static_cast<std::uint64_t>(n));
    };
    std::vector<Point> cps = layouts()[below(static_cast<int>(layouts().size()))];
    for (Point& c : cps) {
        c.x += below(61) - 30;
        c.y += below(61) - 30;
    }
    for (int i = static_cast<int>(cps.size()) - 1; i > 0; --i) std::swap(cps[i], cps[below(i)]);
    return setup(cps);
}

// 从 from 转到 to 的有向角，范围 [-PI, PI]。
inline double turn_angle(double from, double to) {
    const double da = std::fmod(to - from, 2 * PI);
    return std::fmod(2 * da, 2 * PI) - da;
}

// 程序读到的整数度，范围 0 到 359。
inline int degrees(double angle) {
    int d = static_cast<int>(nearest(angle * 180 / PI)) % 360;
    return d < 0 ? d + 360 : d;
}

inline void apply(Pod& pod, const Move& m, bool first) {
    int thrust = m.thrust;
    if (m.boost) {
        thrust = pod.boosted ? MAX_THRUST : BOOST_THRUST;
        pod.boosted = true;
    }
    if (m.shield) pod.shield = SHIELD_TURNS;
    if (pod.shield > 0) thrust = 0;
    if (m.target.x == pod.p.x && m.target.y == pod.p.y) return;
    const double goal = std::atan2(m.target.y - pod.p.y, m.target.x - pod.p.x);
    if (first) {
        pod.angle = turn_angle(0, goal);
    } else {
        const double da = turn_angle(pod.angle, goal);
        pod.angle = da < -MAX_ROTATE ? pod.angle - MAX_ROTATE : da > MAX_ROTATE ? pod.angle + MAX_ROTATE : goal;
    }
    pod.v.x += std::cos(pod.angle) * thrust;
    pod.v.y += std::sin(pod.angle) * thrust;
}

// 两艇中心距降到 800 的时刻。已重叠返回 0，本回合不会相撞返回 10。
inline double hit_time(const Pod& a, const Pod& b) {
    const double px = b.p.x - a.p.x, py = b.p.y - a.p.y, pp = px * px + py * py;
    const double r2 = 4 * POD_RADIUS * POD_RADIUS;
    if (pp <= r2) return 0;
    const double vx = b.v.x - a.v.x, vy = b.v.y - a.v.y, dot = px * vx + py * vy;
    if (dot > 0) return 10;
    const double vv = vx * vx + vy * vy, disc = dot * dot - vv * (pp - r2);
    if (disc < 0 || vv == 0) return 10;
    return (-dot - std::sqrt(disc)) / vv;
}

inline double bounce(Pod& a, Pod& b) {
    double nx = b.p.x - a.p.x, ny = b.p.y - a.p.y;
    const double d = std::sqrt(nx * nx + ny * ny);
    nx /= d;
    ny /= d;
    const double ia = a.shield == SHIELD_TURNS ? 0.1 : 1, ib = b.shield == SHIELD_TURNS ? 0.1 : 1;  // 质量的倒数
    const double k = (nx * (a.v.x - b.v.x) + ny * (a.v.y - b.v.y)) / (ia + ib);
    const double j = k + (k < MIN_IMPULSE ? MIN_IMPULSE : k);
    a.v.x -= nx * j * ia;
    a.v.y -= ny * j * ia;
    b.v.x += nx * j * ib;
    b.v.y += ny * j * ib;
    if (d <= 2 * POD_RADIUS) {
        const double back = (2 * POD_RADIUS - d) / 2 + 0.00001;
        a.p.x -= nx * back;
        a.p.y -= ny * back;
        b.p.x += nx * back;
        b.p.y += ny * back;
    }
    return j;
}

// 线段 from-to 是否进入检查点。
inline bool crosses(const Point& from, const Point& to, const Point& cp) {
    const double dx = to.x - from.x, dy = to.y - from.y, dd = dx * dx + dy * dy;
    Point q = from;
    if (dd != 0) {
        const double u = ((cp.x - from.x) * dx + (cp.y - from.y) * dy) / dd;
        if (u > 1) q = to;
        else if (u > 0) q = {from.x + u * dx, from.y + u * dy};
    }
    q.x -= cp.x;
    q.y -= cp.y;
    return q.x * q.x + q.y * q.y < CP_RADIUS * CP_RADIUS;
}

// 只结算移动、碰撞、过点、衰减和取整。
inline void advance(Game& g, std::vector<Hit>* hits = nullptr) {
    Point from[PODS];
    auto mark = [&] { for (int i = 0; i < PODS; ++i) from[i] = g.pods[i].p; };
    auto check = [&](int i) {
        Pod& pod = g.pods[i];
        if (!crosses(from[i], pod.p, g.cps[pod.next % g.count])) return;
        if (pod.next == LAPS * g.count) pod.finished = true;
        else ++pod.next;
        g.timer[i / 2] = TIMEOUT;
    };
    mark();
    for (double left = 1; left > 0;) {
        double dt = left;
        int a = -1, b = -1;
        for (int i = PODS - 1; i > 0; --i)
            for (int j = i - 1; j >= 0; --j) {
                const double t = hit_time(g.pods[i], g.pods[j]);
                if (t <= dt) { dt = t; a = i; b = j; }
            }
        for (Pod& pod : g.pods) { pod.p.x += pod.v.x * dt; pod.p.y += pod.v.y * dt; }
        left -= dt;
        if (a >= 0) {
            const Point at{(g.pods[a].p.x + g.pods[b].p.x) / 2, (g.pods[a].p.y + g.pods[b].p.y) / 2};
            const double j = bounce(g.pods[a], g.pods[b]);
            if (hits) hits->push_back({a, b, at, j});
        }
        if (left > 0) {
            for (int i = 0; i < PODS; ++i) check(i);
            mark();
        }
    }
    for (int i = 0; i < PODS; ++i) {
        Pod& pod = g.pods[i];
        pod.v = {std::trunc(pod.v.x * FRICTION), std::trunc(pod.v.y * FRICTION)};
        pod.p = {nearest(pod.p.x), nearest(pod.p.y)};
        if (pod.shield > 0) --pod.shield;
        check(i);
    }
    --g.timer[0];
    --g.timer[1];
}

// 结算一个回合并更新胜负。moves 按 pods 的顺序排列。
inline void step(Game& g, const Move (&moves)[PODS], std::vector<Hit>* hits = nullptr) {
    for (int i = 0; i < PODS; ++i) apply(g.pods[i], moves[i], g.turn == 0);
    advance(g, hits);
    ++g.turn;
    if (g.timer[0] <= 0) { g.winner = 1; return; }
    if (g.timer[1] <= 0) { g.winner = 0; return; }
    for (int i = 0; i < PODS; ++i)
        if (g.pods[i].finished) { g.winner = i / 2; return; }
    if (g.turn < MAX_TURNS) return;
    int best = 0;
    auto gap = [&](int i) {
        const Point& c = g.cps[g.pods[i].next % g.count];
        return std::hypot(g.pods[i].p.x - c.x, g.pods[i].p.y - c.y);
    };
    for (int i = 1; i < PODS; ++i) {
        const int a = g.pods[i].next, b = g.pods[best].next;
        if (a > b || (a == b && gap(i) < gap(best))) best = i;
    }
    g.winner = best / 2;
}

}  // namespace racing
