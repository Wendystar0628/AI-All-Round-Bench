# KJ 电路求解器

评分和自测都通过 `kit/tools/host.py` 运行同一套 ngspice 45.2。整板和原理图用共享库，供电和换流夹具用批处理程序。两个入口从同一份源代码编译。

## 端口网络与局部重分解

KJ 在一次电气窗口内固定铜温和器温。电阻拓扑绑定到 KLU 压缩列矩阵后，[stamps.h](stamps.h) 按物料模型和端口原顺序将所有线性电阻编成一个多端口导纳矩阵。独立位置直接使用预装的系数。若同一位置已有动态支路贡献，则逐项按原顺序加入相应电导。温度更新或拆卸网表时释放。直接使用原生节点，所有端口对和泄漏都参与计算。

[build.py](build.py) 的局部重分解从当前行缩放后的列出发。设列 k 的输入未变，沿用原主元顺序，依次考察前驱 j。如果 j 的 L 列未变，或该步的 U[j,k] 为零，则该次消元不改变结果。按前驱顺序归纳，所有前驱都满足此条件时才能沿用整列。任一输入变化或依赖成立就重新分解。历史和有效标记属于本次数值分解对象。中断、换序或阈值变化都会使复用条件失效。

[panel.h](panel.h) 对长列把连续部分放入对齐缓冲区，前部离散项按索引保留。布局只改变临时存储地址。每个行元素的乘减顺序与原分解一致。行为源及其符号导数在一次表达式求值中共享相同子树的值，下一次求值即失效。没有跨窗口的数值缓存。

## 数值分解

开关切换会改变矩阵的数值。普通 KLU 的 `klu_refactor` 沿用上一次的行排列，非零的旧主元也可能已远小于本列其他候选值。消元误差可能使牛顿迭代交替落在两个开关状态，减小时间步也无法改善。

`build.py` 在实数 KLU 的两条消元路径上实施同一条列主元判据。分解得到的乘子为 `L[i,k] = A[i,k] / A[k,k]`，这里的 A 是完成前 k 列消元后的矩阵。所有乘子都满足 `|L[i,k]| × pivrel ≤ 1` 才能沿用旧排列。条件失效时，直接对本次牛顿迭代已经组装的矩阵做带选主元的数值分解。沿用符号分析和已经加载的对角电导，不重新生成激励、时间步或器件状态。只有分解完成后才求解右端项。

共享接口把跨越终点的步长截到实际终点。PWM 的边界从统一时间原点计算。仿真中断或最后一个样本未到终点时，接口拒收该窗口。

## 构建和更新

在 x86-64-v3 Linux 的空工作目录中执行。KLU 使用 AVX2 向量化，C 和 C++ 均关闭浮点乘加收缩。需要 Python 3.12 或更高版本、GCC/G++、make、autoconf、automake、libtool、flex、bison、GNU tar 和 gzip。将 `repo` 指向项目根目录，准备 Ubuntu 的原始源码包 [ngspice_45.2+ds.orig.tar.gz](https://archive.ubuntu.com/ubuntu/pool/universe/n/ngspice/ngspice_45.2+ds.orig.tar.gz)。构建脚本校验源码摘要。

```bash
set -eo pipefail
topic="$repo/topics/十项高难"
solver="$topic/authoring/电子系统综合设计/关节驱动板/solver"
tools="$topic/statements/电子系统综合设计/kit/tools"
python3 "$solver/build.py" ngspice_45.2+ds.orig.tar.gz build
base=$(python3 -c 'import json,sys; r=json.load(open(sys.argv[1])); print(r["path"]+"/"+r["sha256"][:16]+".tar.gz")' "$tools/runtime.json")
mkdir root
tar -xzf "$base" -C root
install -m755 build/bridge.so root/opt/py/bridge.so
install -m755 build/ngspice root/usr/bin/ngspice
install -m644 build/libngspice.so.0 root/usr/lib/x86_64-linux-gnu/libngspice.so.0
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C root -cf - . | gzip -1n > runtime.tgz
sha=$(sha256sum runtime.tgz | cut -d' ' -f1)
cp runtime.tgz "$(dirname "$base")/${sha:0:16}.tar.gz"
echo "$sha"
```

把输出的摘要写到 `kit/tools/runtime.json` 的 `sha256`，再执行 `python3 "$tools/check.py" --self-test --out "$PWD/self-test"`。自检中的 `pivot_error_V` 来自两个节点的开关电路，比较开关动作前后的四个电压与解析解。发行归档按摘要区分。复核历史版本时保留其清单对应的原始归档。
