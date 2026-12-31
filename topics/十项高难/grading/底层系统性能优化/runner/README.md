# 隔离执行器

整卷按[操作说明](../操作说明.md)核对本机评分盘，再用 [grade.py](../grade.py) 运行。以下命令仅供验证执行环境，从私有评分目录运行。宿主为 x86-64 WSL2 Ubuntu 26.04，使用系统 Python、GCC、systemd、cgroup v2、overlayfs、loop 和带用户配额的 ext4。用 Linux root 启动可信裁判，勿在答卷目录加载裁判模块或直接执行答卷。

```bash
python3 -B -m unittest discover -s tests -p 'test_runner.py' -v
```

单独验收一份项目的干净构建时，`PROJECT` 指向已解包的可信公开项目和本题答卷副本，`WORK` 指向新的 Linux ext4 目录。将下例中的 `array` 改为 `qemu` 即可检验整机工程。命令输出 JSON，退出码 0、1、2 分别表示构建通过、答卷构建失败、环境待核查。

```bash
python3 -IB runner.py array --answer "$PROJECT/answer" --kit "$PROJECT/kit" --work "$WORK"
```

- 启动器单独建立挂载、网络、进程、IPC、UTS 和 cgroup 命名空间。切换根目录、清空补充组、切换至 UID 和 GID 65534，设定 no_new_privs 及系统调用限制后才放行待测命令。宿主盘、其他答卷、裁判目录、GPU 和 WSL 互操作入口不挂入。构建所需工具、库、只读题包和运行输入须允许该身份读取。
- `/answer` 使用写时复制，初始内容不占可写限额。改写内容、`/build`、`/tmp`、`/out` 共享一个 64 GiB 硬配额，按实际分配的块计。构建成功后只导出普通文件、目录和指向产物树内部的相对链接。运行时只读挂入产物、系统库与本次规定输入。
- 每个独立进程树使用新资源组。默认 CPU 为 `0,2,4,6,8,10,12,14`，`cpu.max` 为 `800000 100000`。宿主预读产物、系统动态库和输入，检查驻留后放行。使用 `CLOCK_MONOTONIC_RAW` 记录从放行到收齐协议输出且全部后代退出的时间。组外监护进程负责收养孤儿，超时写 `cgroup.kill`，清组前读取原始计数。
- 构建合并标准输出和标准错误，运行时单独收集标准错误。留存最后 1 MiB 和总字节数。触发应急进程数保护、宿主休眠或计量失败交由裁判复核。
- 随附回归用自制 C 程序。磁盘写满检查采用 16 MiB 缩尺配额，内存故障用 8 MiB 组上限。正式构建会读回 64 GiB 配额，回归不实际写满该容量。隔离验证范围见 [test_runner.py](../tests/test_runner.py)，不能代替整卷的标定和题目语义核验。
