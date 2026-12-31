// 双艇竞速模板，只演示输入输出：两艘艇都朝下一个检查点全速前进。
#include <iostream>
#include "racing.hpp"

int main() {
    int laps, count;
    if (!(std::cin >> laps >> count)) return 0;
    std::vector<racing::Point> cps(count);
    for (auto& c : cps) std::cin >> c.x >> c.y;

    struct State { int x, y, vx, vy, angle, next; } pods[4];  // 己方 1、2 号，对方 1、2 号
    while (true) {
        for (auto& p : pods)
            if (!(std::cin >> p.x >> p.y >> p.vx >> p.vy >> p.angle >> p.next)) return 0;
        for (int i = 0; i < 2; ++i) {
            const racing::Point& goal = cps[pods[i].next];
            std::cout << static_cast<int>(goal.x) << ' ' << static_cast<int>(goal.y) << " 200" << std::endl;
        }
    }
}
