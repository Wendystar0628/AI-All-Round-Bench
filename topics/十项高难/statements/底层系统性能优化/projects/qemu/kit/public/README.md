# QEMU 公开自测

以下命令在 `projects/qemu/` 下执行。自测可反复运行，占用作答时间。任何公开用时和相对值都不计分。

```bash
./kit/build
./kit/check                    # quick，单核启动一次 Linux，完成 boot 并关机
./kit/check smp pages          # 任选一个或多个，每个都单独启动
./kit/check switch --cpus 4 --rounds 8 --seed 13 --compare
./kit/check --baseline mixed   # 只运行同模式原版并刷新记录
./kit/check --compare mixed    # 缺同输入的原版记录时先补测，再测当前版
./kit/build --release
./kit/check all --compare      # 按任务书的发行配置核对五项
```

`./kit/check --list` 列出样例，`--help` 列出参数。`--json` 输出逐例记录，含每轮输入、结果摘要和毫秒数。失败时会给出出错阶段与重现命令。默认自测单进程时限 30 秒，可传 `--timeout 60` 等调整。

## 看懂输出

- 每个 Linux 实例的全程 `elapsed_ms` 从启动进程计到正常关机退出。工作用时 `work_ms` 是各轮 `steps_ms` 的合计，不含启动至就绪和最后一轮至退出的时间。制盘、编译客体程序、计算期望值均在启动前完成。
- 多轮 Linux 自测有同输入的原版记录时，可看 `weighted_work_ms`。它用本机一次原版的每轮用时作参照，演示[长期压力场的工作成本](../../task.md#计量与得分)。正式 S 场每个实例测一对，用该例当场原版的八个轮间隔作为双方共同参照。即使把 `switch` 改成四核八轮，也只检验这个公开工作盘。
- 自测比值为当前值除以原版值，越低越好。正式评卷只有 G2 和 G3 各测三对，逐项分别取双方三次成本的中位数。其他实例各测一对，直接用双方本次成本。时间项的加速倍率为原版成本除以答卷成本，越高越好。公开缓存与比值不进入正式判分。
- 能创建资源组时显示 `memory.peak`。没有相应权限时显示 `wait4/RSS`，只作本机参考。Linux 额外内存按峰值减 2 GiB。两次测量口径相同时才比较额外内存。
- fast 和 release 分别使用同模式原版。检查器按当前构建自动选择，也可单独用 `--baseline --release` 运行发行原版。有对应记录时自动显示当前值除以原版值，越低越好。记录存放在 `.checks/`，设置 `BUILD_DIR` 时存放在该目录内。机器负载改变后可用 `--baseline` 刷新。
- 公开盘的输入文件为 [input.txt](input.txt)，期望值由 [reference.py](reference.py) 独立计算。每次启动的第 `i` 轮使用 SHAKE128 对 ASCII 字符串 `<seed>:<i>` 取 16 字节，转为 32 个小写十六进制字符。默认种子为 0。`switch` 默认四轮，其余一轮。可指定 1 至 32 轮。`smp` 使用四核，其余默认单核。

## 自制 Linux 负载

复制 [example.c](example.c)，修改其中的 `run`。不需要安装交叉工具链或自行制盘。下面的示例用原版核对三轮结果，后续同输入可复用原版记录。

```bash
mkdir -p build
cp kit/public/example.c build/mine.c
./kit/check --source build/mine.c --cpus 4 --rounds 3 --seed 42
```

小样默认用 Clang 编译静态 RV64GC 程序，支持 `--march rv64gcv` 等参数。可用 [rv.h](rv.h) 中的系统调用和 [start.h](start.h) 的入口，程序无需 libc。`nonce` 是以 NUL 终止的 32 字符输入，`round` 从 1 开始。一次启动内保留静态变量和临时文件。也可以自己给出各轮应返回的无符号 64 位整数，从而只启动当前版一次。例如将小样改成

```c
#include "start.h"

static u64 run(unsigned round, const char *nonce, unsigned cpus) {
    return round * cpus;
}
```

再运行

```bash
./kit/check --source build/mine.c --cpus 4 --rounds 3 --expect 4,8,12
```

`--input path` 将自备文件放到只读的 `/work/data`。需要多个程序、汇编、库或自备数据树时，还可以使用以下两个入口。

| 入口 | 约定 |
|---|---|
| `--program path` | 直接提供静态 RV64 Linux ELF，按下述接口读写。可与 `--input` 一起使用。 |
| `--disk path` | 直接提供 ext4 raw 镜像，根目录含可执行的 `run` 及任意所需文件。可用 `mke2fs -q -F -t ext4 -d build/tree build/test.raw 32M` 从目录制盘。路径不能含逗号。 |

[客体驱动](init.c) 把盘只读挂在 `/work`，进入内存文件系统 `/tmp`，每次启动只执行一次 `/work/run`。参数 `argv[1]` 为十进制核数。工作程序每轮从标准输入读满 32 字节 nonce，无换行，向标准输出写满 32 字节二进制结果并及时刷新。收到 EOF 后以 0 退出。标准错误定向到 `/dev/null`。当盘根有 `tmp`、`proc`、`dev` 目录时，驱动也将对应文件系统绑定到这些位置。

驱动对 nonce 的 32 个 ASCII 字节、32 字节结果、8 字节小端核数顺次拼接后计算 SHA-256。[start.h](start.h) 把 `run` 的返回值写成 8 字节小端，后补 24 个零。`--expect` 使用同一表示。自制负载未给 `--expect` 时自动与原版逐轮比对，请让输出在同输入下可复现。

## 可选裸机微测

```bash
./kit/check bare
cp kit/public/bare.c build/micro.c
./kit/check bare --source build/micro.c --seed 1 --compare
```

[bare.c](bare.c) 只需实现 `static u64 probe(u64 seed)`。自制版本也能传 `--expect` 指定一个返回值。该入口使用 64 MiB 内存、单核、M 态直载，由串口回报结果再关机。输出中的“各轮”包含从进程启动到收到回报的全部时间，额外内存减去 64 MiB。它不运行 OpenSBI 或 Linux，不挂盘，不在 `all` 内，也不增加正式机器要求。
