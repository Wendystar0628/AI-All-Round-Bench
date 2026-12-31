# 电子题 KJ 完整运行环境的安装

**可以只用公开软件源和本仓库的自研代码，从零重建 KJ 工具包。** 先在联网的准备机上取件、编译和验收，再把生成的单个归档交给离线作答与判卷环境。没有预制包时用下方的第一种方法。已有同摘要包时可直接跳到[接入与自检](#接入与自检)。

本页解决独立 Linux 运行环境。题目工作区内另有[随卷工具和电源符号](随卷依赖.md)，交给[外部依赖准备工具](../prepare.py)处理。两部分都要准备。

## 一、从公开上游自动构建

### 需要什么

在 x86-64-v3 的 Ubuntu 26.04 或配套 WSL 2 上运行。使用独立普通账户，Python 3.12 以上，缓存、临时目录和输出目录都放在仓库外、支持软链接与硬链接的 Linux 文件系统。建议预留 6 GiB 以上空间，路径不含空格。编译需要 AVX2。仅需在准备机安装构建工具，任务环境内的 KiCad、Python 库等由脚本取回。

在专用准备机上由管理员按需安装以下依赖。已装齐时直接核对。下方默认使用 Ubuntu 的 GCC 15。在装过其他编译器或可选开发库的机器上，优先使用干净的 Ubuntu 环境。

~~~bash
sudo apt-get update
sudo apt-get install -y python3 ca-certificates dpkg tar gzip build-essential \
  binutils autoconf automake libtool pkgconf bison flex libfl-dev \
  shared-mime-info libglib2.0-bin libgdk-pixbuf-2.0-0 librsvg2-common
~~~

回到普通账户，从测评仓库根目录执行以下命令。只下载已登记来源，逐件比对大小和 SHA-256。Ubuntu 安装包和 Python wheel 在私有目录里按需取出文件，不运行软件包的安装脚本，不把第三方程序写进 Git。Linux 上的三个系统工具负责生成 MIME、GSettings 和 SVG 加载器缓存。

~~~bash
set -eu
test "$(id -u)" -ne 0
test "$(uname -m)" = x86_64
grep -qw avx2 /proc/cpuinfo
python3 -IB -c 'import sys; assert sys.version_info >= (3,12)'
D="$PWD/topics/十项高难/复测/依赖"
CACHE="$HOME/retest/kj-inputs"
KJ_TOOLS="$HOME/retest/kj"
python3 -IB "$D/kj/build_runtime.py" --cache "$CACHE" --out-dir "$KJ_TOOLS" --jobs 4
python3 -IB "$D/materials.py" kj --dir "$KJ_TOOLS" --check
~~~

`--jobs` 控制编译并行度，可取 1 至 8，下载最多并行四路。输出文件名为 `592a0b00f8c2ae2f.tar.gz`，共 512,479,862 字节，SHA-256 应为 `592a0b00f8c2ae2fad18034922ff380bc75d1e92ca66c4dce2cfd2bd365b169d`。整个包须与[随卷环境清单](../../../statements/电子系统综合设计/kit/tools/runtime.json)匹配。已存在的同摘要输出会直接复用，文件冲突时保留原件。构建只准备运行环境，不会自动开始答题或评分。

### 公开软件从哪里来

| 软件 | 来源和本地处理 |
|---|---|
| KiCad 10.0.9、pcbnew | 从 [KiCad 官方 PPA](https://ppa.launchpadcontent.net/kicad/kicad-10.0-releases/ubuntu/) 提取 Ubuntu 26.04 的命令行工具、插件、Python 绑定和资源。另一份 Ubuntu KiCad 包只提供原环境中的版权说明 |
| Python 3.14.4、bwrap、字体、系统库 | 按 [Ubuntu 与 KiCad 清单](ubuntu.json)从 [Ubuntu 历史快照](https://snapshot.ubuntu.com/)或[软件仓库](https://archive.ubuntu.com/ubuntu/)获取。使用本机文件前也要核对字节数及摘要 |
| NumPy、SciPy、scikit-fem、motulator、Shapely、Gmsh 等 | 从 [PyPI](https://pypi.org/) 取得 [17 个固定 wheel](python_packages.json)，其中 [Gmsh 4.14.1](https://pypi.org/project/gmsh/4.14.1/) 包含 Python 入口与动态库。按原运行环境的文件清单还原，无需给系统 Python 安装这些库 |
| ngspice 45.2 | 从 [Ubuntu ngspice 软件包页](https://packages.ubuntu.com/resolute/ngspice)所列的[原始源码](https://archive.ubuntu.com/ubuntu/pool/universe/n/ngspice/ngspice_45.2+ds.orig.tar.gz)和两个二进制包获取源文件、扩展模型、辅助脚本与许可信息。使用[项目求解器代码](../../../authoring/电子系统综合设计/关节驱动板/solver/build.py)及[桥接代码](../../../statements/电子系统综合设计/kit/tools/bridge.cpp)在本机编译专用组件 |
| Freerouting 2.6.0 | 从 [Freerouting 官方发行页](https://github.com/freerouting/freerouting/releases/tag/v2.6.0)获取 `freerouting-cli-2.6.0-linux-x64.tar.gz` 及同版许可文件，本版使用原生 Linux CLI，无需另装 Java |

[构建入口](build_runtime.py)固定 Freerouting 和 ngspice 的下载地址、大小与摘要。[Ubuntu 还原程序](ubuntu.py)与 [Python 还原程序](python_packages.py)分别处理对应清单。[求解器构建入口](solver.py)沿用项目的数值计算修改，固定两次 configure 的生成时间、GCC 路径映射和两个 ELF 链接标识，以重现编译元数据。所有组件最终均须通过完整文件 SHA-256。清单 [files.json](files.json) 的普通文件记录为 `[Linux 模式, 字节数, SHA-256]`，目录和链接只记录模式与必要的目标。清单不含第三方程序内容。

### 离线安装和故障处理

需要在另一台 Linux 机器上离线编译时，先按上节准备同一提交的脚本和系统工具。联网准备端只执行下面第一条，复制整个 `CACHE` 目录到目标机，设置该机的 `D`、`CACHE`、`KJ_TOOLS` 后再执行第二条。

~~~bash
# 联网准备机
python3 -IB "$D/kj/build_runtime.py" --cache "$CACHE" --download-only --jobs 4
# 离线构建机
python3 -IB "$D/kj/build_runtime.py" --cache "$CACHE" --out-dir "$KJ_TOOLS" --offline --jobs 4
~~~

完整缓存包含 221 个 Ubuntu 与 KiCad 软件包、17 个 wheel、5 项布线及电路求解材料，合计约 393 MB。子目录为 `ubuntu/`、`wheels/` 和 `eda/`。首次直接构建可能复用准备机上同摘要的系统文件，因此要跨机搬运时先执行 `--download-only` 补全缓存。已有获准使用的同摘要 `bridge.so`、`libngspice.so.0`、`ngspice` 时，构建命令可加 `--components 三个文件所在目录` 跳过求解器编译。

- **下载中断或上游移除文件**时保留已核验缓存，重试或按清单把获准使用的原始文件补入对应子目录，不使用近似版本替换。
- **编译结果和原包不一致**时，先核查工具链。复现时使用 Ubuntu 26.04、GCC/G++ 15.2.0-16ubuntu1、binutils 2.46-3ubuntu2.2、glibc 2.43-2ubuntu2.9、autoconf 2.72、automake 1.18.1、libtool 2.5.4、bison 3.8.2、flex 2.6.4、GNU tar 1.35、gzip 1.14。预装可选开发库、工具链变化或换行被更改都可能影响输出。遇到不一致时不得改写题包校验值。
- **完整性检查**涵盖 4,655 个普通文件、405 个目录和 24 个软链接，并核验最终压缩包摘要。只有全部一致才写入目标目录。安装后仍需单独验收隔离和仿真环境。

## 二、复用已有包或解包目录

持有完整归档时，可以按[专用材料指南](../专用材料.md)本地导入或从获准的 HTTPS 目录取件。已有完整解包目录，或只有先前归档与三份配套组件时，还可以按以下方式复原，无需重新下载所有软件包。

### 从本版解包目录复原

在 Linux 或 WSL 的普通账户操作，使用 Python 3.11 以上、GNU tar 和 GNU gzip。在仓库根目录执行。将 `root` 替换为已核实版本的目录，直接包含 `opt/` 和 `usr/`。例如，同一 Linux 账户此前运行过本版工具时，可以读取 [host.py](../../../statements/电子系统综合设计/kit/tools/host.py) 保留的解包目录。

```bash
set -euo pipefail
script="$PWD/topics/十项高难/复测/依赖/kj/repack.py"
root="/var/tmp/kj1-$(id -u)-592a0b00f8c2ae2f/root"
dest="$HOME/kj-restored"
python3 -I -B "$script" --root "$root" --out-dir "$dest"
```

输入应保留文件内容、权限和符号链接，根目录权限为 `0700`。不要清理缓存、改动原目录或从 Windows 资源管理器复制其中的文件。请使用 Linux 原生文件系统暂存和输出。输出位置须在输入目录外，保留约 1 GiB 空间。

### 从前代归档升级

本方法只接受 `0f111357d61b9a99.tar.gz`，SHA-256 为 `0f111357d61b9a9923ff8459f5be99b40cbe711180a7174a48d4b28bdd749716`。两个版本的 5,084 个归档成员中只有三个文件发生变化。升级时预留至少 3 GiB 临时空间，编译工具所需空间另计。

如需重新编译这三个组件，建议直接执行本页第一节。将 `--previous` 和 `--components` 替换为前代包路径及含 `bridge.so`、`ngspice` 和 `libngspice.so.0` 的目录。

```bash
set -euo pipefail
script="$PWD/topics/十项高难/复测/依赖/kj/repack.py"
dest="$HOME/kj-restored"
python3 -I -B "$script" --previous "$HOME/0f111357d61b9a99.tar.gz" \
  --components "$HOME/kj-build" --out-dir "$dest"
```

[复原脚本](repack.py)在独立临时目录验收前代包、解包、替换三个文件并核对各自的 SHA-256。它不会执行包内程序。编译环境、链接器或编译参数与原机有差异，生成的组件可能无法通过核验。这时保留错误记录，另取匹配的组件或完整包，勿修改 `runtime.json` 的摘要。

## 接入与自检

两种方法都只在完整归档通过 SHA-256 核对后写入目标文件，已有同名文件会保留。对已有归档也可以在 Linux 下独立核对。将 `dest` 设置为包含归档的目录。

```bash
export KJ_TOOLS="${dest:-$HOME/retest/kj}"
(cd "$KJ_TOOLS" && echo '592a0b00f8c2ae2fad18034922ff380bc75d1e92ca66c4dce2cfd2bd365b169d  592a0b00f8c2ae2f.tar.gz' | sha256sum -c -)
```

在同一 Linux 环境按[电子题复测说明](../../交付物判卷.md#电子系统综合设计)进行运行环境自检。若从 Windows 发起 WSL 命令，另核实该进程实际收到的 `KJ_TOOLS`，或在本地发卷和判卷副本中同步 `runtime.json` 的 Linux 路径。归档摘要通过只证明材料一致，仍须验收隔离、CPU 绑定和自检结果。
