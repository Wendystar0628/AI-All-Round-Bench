# 双艇竞速练习

从合卷根目录运行。需要 Linux x86-64、Python 3.10 以上和支持 C++17 的 g++。在 PowerShell 中把 `python3` 换成 `wsl.exe --exec python3`。

```sh
python3 -B racing/play.py racing/player.cpp --vs A
python3 -B racing/play.py answer/racing/player.cpp --vs B --seed 37 --pairs 6 --jobs 2
python3 -B racing/play.py answer/racing/player.cpp --vs scratch/previous.cpp --out scratch/test-1
```

- `--vs` 可填 `A`、`B` 或另一份 `.cpp` 的路径。
- `--pairs N` 连续比 N 条赛道，种子依次加 1，每条赛道换边各一局。
- `--jobs N` 同时进行 N 局。每局占用两个处理器，并行过多会让计时变差。
- `--out` 指定一个尚不存在的结果目录，默认在 `racing/runs/` 下新建。

己方程序按正式预算计时，超时即判负。陪练不限时。

每局生成三个文件：

| 文件 | 内容 |
|---|---|
| `0001.json` | 胜负、结束原因、回合数、双方过点数、用时和故障 |
| `0001.txt` | 回放，拖入 [viewer.html](viewer.html) 观看 |
| `0001.log` | 己方程序的标准错误 |

自己写模拟、自对弈或调参工具时，可以直接使用 `racing.hpp`：`make_game(seed)` 生成开局，`step(game, moves)` 结算一个回合并更新胜负。

```cpp
#include "racing.hpp"

racing::Game g = racing::make_game(42);
while (g.winner < 0) {
    racing::Move moves[4];                      // 0、1 号属先手方，2、3 号属后手方
    for (int i = 0; i < 4; ++i) {
        moves[i].target = g.cps[g.pods[i].next % g.count];
        moves[i].thrust = 200;
    }
    racing::step(g, moves);
}
```

## 回放格式

文本文件，每行以关键字开头。

| 行 | 内容 |
|---|---|
| `seed` `first` `second` | 种子、先手方和后手方的名称 |
| `checkpoints` | 各检查点的 x、y |
| `turn` | 回合数、双方超时计数，随后四艘艇各 8 个数：x、y、vx、vy、角度、累计检查点序号、护盾冷却、冲刺是否用掉 |
| `move` | 艇编号、目标 x、目标 y、动作、附加文字，写在它所产生的 `turn` 之前 |
| `hit` | 相撞两艇的编号、碰撞点 x 和 y、冲量 |
| `winner` | 胜方 0 或 1，以及 `finish`、`timeout`、`limit`、`fault` 之一 |
