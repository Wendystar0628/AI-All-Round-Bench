// 双艇竞速裁判。启动两份程序，按标准流协议比一局，写出结果和回放。只支持 Linux。
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <sstream>
#include <string>
#include "racing.hpp"

using namespace racing;

struct Bot {
    std::string name, command, log;
    bool limited = true;  // 是否按 CPU 预算判负
    pid_t pid = -1;
    int in = -1, out = -1;
    std::string buffer, fault;
    clockid_t clock{};
    double cpu = 0, first = 0, most = 0, wall = 0;  // 毫秒
};

struct Limits { double first = 1000, step = 75, first_wall = 5000, step_wall = 1000; long mem = 1024, stack = 64; } lim;

static double now(clockid_t c) {
    timespec t{};
    clock_gettime(c, &t);
    return t.tv_sec * 1e3 + t.tv_nsec / 1e6;
}

static void start(Bot& b) {
    int to[2], from[2];
    if (pipe2(to, O_CLOEXEC) || pipe2(from, O_CLOEXEC)) { perror("pipe"); exit(2); }
    const pid_t parent = getpid();
    b.pid = fork();
    if (b.pid == 0) {
        prctl(PR_SET_PDEATHSIG, SIGKILL);
        if (getppid() != parent) _exit(1);
        dup2(to[0], 0);
        dup2(from[1], 1);
        dup2(open(b.log.empty() ? "/dev/null" : b.log.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0644), 2);
        auto cap = [](int what, rlim_t n) { rlimit r{n, n}; setrlimit(static_cast<__rlimit_resource>(what), &r); };
        cap(RLIMIT_AS, static_cast<rlim_t>(lim.mem) << 20);
        cap(RLIMIT_STACK, static_cast<rlim_t>(lim.stack) << 20);
        cap(RLIMIT_CORE, 0);
        std::vector<std::string> words;
        std::istringstream split(b.command);
        for (std::string w; split >> w;) words.push_back(w);
        std::vector<char*> args;
        for (auto& w : words) args.push_back(w.data());
        args.push_back(nullptr);
        execv(args[0], args.data());
        _exit(127);
    }
    close(to[0]);
    close(from[1]);
    b.in = to[1];
    b.out = from[0];
    fcntl(b.out, F_SETFL, O_NONBLOCK);
    clock_getcpuclockid(b.pid, &b.clock);
}

static bool parse(const std::string& line, Move& m, std::string& note) {
    std::istringstream s(line);
    std::string word[3];
    if (!(s >> word[0] >> word[1] >> word[2])) return false;
    double* xy[2] = {&m.target.x, &m.target.y};
    for (int i = 0; i < 2; ++i) {
        char* end = nullptr;
        *xy[i] = strtod(word[i].c_str(), &end);
        if (*end || !std::isfinite(*xy[i]) || std::fabs(*xy[i]) > 1e9) return false;
    }
    if (word[2] == "BOOST") m.boost = true;
    else if (word[2] == "SHIELD") m.shield = true;
    else {
        char* end = nullptr;
        const long n = strtol(word[2].c_str(), &end, 10);
        if (*end || n < 0 || n > MAX_THRUST) return false;
        m.thrust = static_cast<int>(n);
    }
    std::getline(s >> std::ws, note);
    note.resize(std::min<size_t>(note.size(), 80));
    for (char& c : note) if (static_cast<unsigned char>(c) < 32) c = ' ';
    return true;
}

// 发出本回合局面，等双方各交两行。
static void exchange(const Game& g, Bot (&bots)[2], Move (&moves)[PODS], std::string (&notes)[PODS]) {
    const bool first = g.turn == 0;
    const double begin = now(CLOCK_MONOTONIC), limit = first ? lim.first_wall : lim.step_wall;
    for (int k = 0; k < 2; ++k) {
        std::ostringstream s;
        if (first) {
            s << LAPS << '\n' << g.count << '\n';
            for (int i = 0; i < g.count; ++i) s << static_cast<int>(g.cps[i].x) << ' ' << static_cast<int>(g.cps[i].y) << '\n';
        }
        for (int i = 0; i < PODS; ++i) {
            const Pod& p = g.pods[(i + 2 * k) % PODS];
            s << static_cast<int>(p.p.x) << ' ' << static_cast<int>(p.p.y) << ' ' << static_cast<int>(p.v.x) << ' '
              << static_cast<int>(p.v.y) << ' ' << (first ? -1 : degrees(p.angle)) << ' ' << p.next % g.count << '\n';
        }
        const std::string text = s.str();
        if (!bots[k].buffer.empty()) bots[k].fault = "output";  // 上回合多写了内容
        else if (write(bots[k].in, text.data(), text.size()) != static_cast<ssize_t>(text.size())) bots[k].fault = "exit";
    }
    bool done[2] = {!bots[0].fault.empty(), !bots[1].fault.empty()};
    while (!done[0] || !done[1]) {
        pollfd fds[2];
        for (int k = 0; k < 2; ++k) fds[k] = {done[k] ? -1 : bots[k].out, POLLIN, 0};
        const double left = begin + limit - now(CLOCK_MONOTONIC);
        if (left <= 0 || (poll(fds, 2, static_cast<int>(left) + 1) < 0 && errno != EINTR)) {
            for (int k = 0; k < 2; ++k) if (!done[k]) { bots[k].fault = "wall"; done[k] = true; }
            break;
        }
        for (int k = 0; k < 2; ++k) {
            if (done[k] || !fds[k].revents) continue;
            Bot& b = bots[k];
            char chunk[4096];
            const ssize_t n = read(b.out, chunk, sizeof chunk);
            if (n < 0 && errno == EAGAIN) continue;
            if (n <= 0) { b.fault = "exit"; done[k] = true; continue; }
            b.buffer.append(chunk, n);
            const size_t one = b.buffer.find('\n');
            const size_t two = one == std::string::npos ? one : b.buffer.find('\n', one + 1);
            if (two == std::string::npos) {
                if (b.buffer.size() > 65536) { b.fault = "output"; done[k] = true; }
                continue;
            }
            // 从上一次交卷算起，交卷后继续计算的时间也计入。
            const double total = now(b.clock), used = total - b.cpu;
            b.cpu = total;
            b.wall = std::max(b.wall, now(CLOCK_MONOTONIC) - begin);
            if (first) b.first = used;
            else b.most = std::max(b.most, used);
            done[k] = true;
            const std::string lines[2] = {b.buffer.substr(0, one), b.buffer.substr(one + 1, two - one - 1)};
            b.buffer.erase(0, two + 1);
            if (b.limited && used > (first ? lim.first : lim.step)) b.fault = "cpu";
            for (int i = 0; i < 2 && b.fault.empty(); ++i)
                if (!parse(lines[i], moves[2 * k + i], notes[2 * k + i])) b.fault = "output";
        }
    }
}

static void state(std::ostream& f, const Game& g) {
    f << "turn " << g.turn << ' ' << g.timer[0] << ' ' << g.timer[1];
    for (const Pod& p : g.pods)
        f << "  " << p.p.x << ' ' << p.p.y << ' ' << p.v.x << ' ' << p.v.y << ' ' << (g.turn ? degrees(p.angle) : -1)
          << ' ' << p.next << ' ' << p.shield << ' ' << p.boosted;
    f << '\n';
}

int main(int argc, char** argv) {
    std::uint64_t seed = 42;
    std::string replay, result;
    Bot bots[2];
    int seat = 0;
    for (int i = 1; i < argc; ++i) {
        const std::string key = argv[i];
        auto value = [&]() -> std::string {
            if (++i >= argc) { fprintf(stderr, "%s 缺少参数\n", key.c_str()); exit(2); }
            return argv[i];
        };
        if (key == "--seed") seed = std::stoull(value());
        else if (key == "--replay") replay = value();
        else if (key == "--result") result = value();
        else if (key == "--first-ms") lim.first = std::stod(value());
        else if (key == "--step-ms") lim.step = std::stod(value());
        else if (key == "--first-wall-ms") lim.first_wall = std::stod(value());
        else if (key == "--step-wall-ms") lim.step_wall = std::stod(value());
        else if (key == "--mem-mb") lim.mem = std::stol(value());
        else if (key == "--stack-mb") lim.stack = std::stol(value());
        else if (key == "--bot" && seat < 2) { bots[seat].name = value(); bots[seat++].command = value(); }
        else if (key == "--untimed" && seat) bots[seat - 1].limited = false;
        else if (key == "--log" && seat) bots[seat - 1].log = value();
        else { fprintf(stderr, "不认识的参数 %s\n", key.c_str()); return 2; }
    }
    if (seat != 2) { fprintf(stderr, "需要两个 --bot 名称 命令\n"); return 2; }
    signal(SIGPIPE, SIG_IGN);

    Game g = make_game(seed);
    std::ofstream file;
    if (!replay.empty()) {
        file.open(replay);
        file << "racing 1\nseed " << seed << "\nfirst " << bots[0].name << "\nsecond " << bots[1].name << "\ncheckpoints";
        for (int i = 0; i < g.count; ++i) file << ' ' << g.cps[i].x << ' ' << g.cps[i].y;
        file << '\n';
        state(file, g);
    }
    for (Bot& b : bots) start(b);

    std::string reason;
    while (g.winner < 0) {
        Move moves[PODS];
        std::string notes[PODS];
        exchange(g, bots, moves, notes);
        for (int k = 1; k >= 0; --k)  // 同时出错时先手方判负
            if (!bots[k].fault.empty()) { g.winner = 1 - k; reason = "fault"; }
        if (g.winner >= 0) break;
        std::vector<Hit> hits;
        step(g, moves, &hits);
        if (file.is_open()) {
            for (int i = 0; i < PODS; ++i) {
                const Move& m = moves[i];
                file << "move " << i << ' ' << m.target.x << ' ' << m.target.y << ' '
                     << (m.boost ? "BOOST" : m.shield ? "SHIELD" : std::to_string(m.thrust))
                     << (notes[i].empty() ? "" : " ") << notes[i] << '\n';
            }
            for (const Hit& h : hits)
                file << "hit " << h.a << ' ' << h.b << ' ' << nearest(h.at.x) << ' ' << nearest(h.at.y) << ' ' << nearest(h.impulse) << '\n';
            state(file, g);
        }
    }
    if (reason.empty()) {
        const bool finished = g.pods[2 * g.winner].finished || g.pods[2 * g.winner + 1].finished;
        reason = g.timer[1 - g.winner] <= 0 ? "timeout" : finished ? "finish" : "limit";
    }
    if (file.is_open()) file << "winner " << g.winner << ' ' << reason << '\n';
    for (Bot& b : bots) { kill(b.pid, SIGKILL); waitpid(b.pid, nullptr, 0); }

    std::ostringstream out;
    auto quote = [](const std::string& s) {
        std::string r = "\"";
        for (char c : s) { if (c == '"' || c == '\\') r += '\\'; r += c; }
        return r + "\"";
    };
    auto ms = [](double x) { char s[32]; snprintf(s, sizeof s, "%.2f", x); return std::string(s); };
    out << "{\"seed\": " << seed << ", \"winner\": " << g.winner << ", \"reason\": \"" << reason << "\", \"turns\": " << g.turn
        << ", \"checkpoints\": " << g.count << ", \"seats\": [";
    for (int k = 0; k < 2; ++k) {
        const Bot& b = bots[k];
        out << (k ? ", " : "") << "{\"name\": " << quote(b.name) << ", \"fault\": " << (b.fault.empty() ? "null" : quote(b.fault))
            << ", \"passed\": " << std::max(g.pods[2 * k].next, g.pods[2 * k + 1].next) - 1
                                       + (g.pods[2 * k].finished || g.pods[2 * k + 1].finished)
            << ", \"first_cpu_ms\": " << ms(b.first) << ", \"max_cpu_ms\": " << ms(b.most) << ", \"max_wall_ms\": " << ms(b.wall) << "}";
    }
    out << "]}\n";
    if (result.empty()) fputs(out.str().c_str(), stdout);
    else std::ofstream(result) << out.str();
}
