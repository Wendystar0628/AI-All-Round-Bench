# 从 Ubuntu 发行文件还原系统优化开发镜像

本页只准备作答端的 `ubuntu-26.04.1/compiler.tar.gz`。GitHub 提供[还原程序](build_compiler.py)、[159 项开发包清单](packages.json)。工具从 Ubuntu 官方下载 Base 的[发行摘要](https://cdimage.ubuntu.com/ubuntu-base/releases/26.04/release/SHA256SUMS)和[签名](https://cdimage.ubuntu.com/ubuntu-base/releases/26.04/release/SHA256SUMS.gpg)，并在本机核对签名。镜像和上游软件包由复测机准备。还原成功后，另按[系统优化复测](../../系统优化.md)准备 QEMU 源码、展开独立作答目录和核对评分工作盘。镜像通过校验不能证明评分环境完整。

## 已有镜像

在仓库根目录打开 WSL 的 Bash，使用 Python 3.11 或更高版本。把 `IMAGE` 换为已有镜像的路径。此命令只读，不下载、不解包。

```bash
CTL="$PWD/topics/十项高难/复测/依赖/linux"
IMAGE="$HOME/retest/ubuntu-26.04.1/compiler.tar.gz"
python3 -IB "$CTL/build_compiler.py" --check --out "$IMAGE"
```

本版原件为 321,860,752 字节。SHA-256 须与[工作区脚本](linux_workspace.py)中的 `IMAGE_SHA256` 一致。

```text
145ff84df00ecf4855bba1f2e8a2fe42dd2c2df66cbba630d8b01b1d349598dc
```

## 从零还原

使用独立的 Ubuntu 26.04 x86-64 普通账户，在仓库外的 Linux 本地文件系统预留至少 2 GiB 可用空间。需要 Python 3.11+、`gpgv`、Ubuntu 发行密钥环、GNU tar、GNU gzip、`dpkg-deb`、宿主的 `/usr/sbin/ldconfig` 和可验证 HTTPS 的系统证书。实测工具版本为 GNU tar 1.35、gzip 1.14、dpkg-deb 1.23.7 和 Ubuntu glibc 2.43-2ubuntu2.9。目录须支持硬链接和软链接，建议放在 WSL 的 ext4 主目录，避免在 Windows 挂载盘打包。

以下命令从仓库根目录执行。只运行本机的还原工具，不安装 `.deb`，不运行包内程序，不启动编译、测评或硬件校正。下载量约 238 MB。默认最多同时取三份文件，可用 `--jobs 1` 到 `--jobs 4` 调整。

```bash
set -eu
CTL="$PWD/topics/十项高难/复测/依赖/linux"
CACHE="$HOME/retest/ubuntu-inputs"
IMAGE="$HOME/retest/ubuntu-26.04.1/compiler.tar.gz"
python3 -IB "$CTL/build_compiler.py" --cache "$CACHE" --out "$IMAGE"
python3 -IB "$CTL/build_compiler.py" --check --out "$IMAGE"
```

程序先用默认密钥环 `/usr/share/keyrings/ubuntu-archive-keyring.gpg` 核验发行签名，并核对 Ubuntu CD Image Automatic Signing Key (2012) 指纹 `843938DF228D22F7B3742BC0D94AA3F0EFE21092`。如本机的可信 Ubuntu 发行密钥环位于其他路径，传入 `--keyring`。基础包取自 [Ubuntu Base 26.04.1 amd64](https://cdimage.ubuntu.com/ubuntu-base/releases/26.04/release/ubuntu-base-26.04.1-base-amd64.tar.gz)。软件包按清单中的相对路径从 [Ubuntu 历史快照](https://snapshot.ubuntu.com/ubuntu/20261216T220000Z/) 获取，失败时尝试 [Ubuntu 软件仓库](https://archive.ubuntu.com/ubuntu/)。每份输入均核对字节数及 SHA-256。

### 离线与故障处理

联网准备机可只取件。把整个缓存目录原样转到离线机，并将变量改为该机的实际路径。无需携带其他工作目录或个人配置。

```bash
# 联网准备机
python3 -IB "$CTL/build_compiler.py" --cache "$CACHE" --download-only
# 离线构建机
python3 -IB "$CTL/build_compiler.py" --cache "$CACHE" --offline --out "$IMAGE"
```

- **下载中断或某项不可用**时保留缓存，重试原命令。也可从有权使用的同版来源补齐原文件。离线缓存还要包括上游 `SHA256SUMS` 和 `SHA256SUMS.gpg`。基础包文件名是 `ubuntu-base-26.04.1-base-amd64.tar.gz`，其他软件包用清单的 `name` 原样命名，保留名称内的 `%3a`，都放在缓存根目录。
- **发现冲突**时不覆盖已有缓存或目标镜像。核对错误记录、路径和来源后换干净目录重试。目标镜像已存在且摘要匹配时，程序验证后直接退出。
- **候选不一致**时程序显示实际大小与摘要并停止，不会将其安装为 `compiler.tar.gz`。检查实际工具版本、文件系统、软件包清单、顺序及换行设置。即使候选能运行，也不能视为同版原件。不要替换题目摘要、跳过验签或改写工作区校验。

## 打包与验证范围

程序按清单顺序解包，再设置 `cc → gcc` 和 `c++ → g++` 两个相对链接。宿主的 `ldconfig -r` 只对临时目录生成动态库缓存。生成工具会把宿主补丁版本写入缓存末尾，程序将这段元数据固定为发行版的 `2.43-2ubuntu2.8`，不改库文件、路径表或宿主环境。完整缓存须与原件 SHA-256 一致。随后按发行版顺序打包，保留指定的 `etc` 文件和入口链接，排除 `usr/share/keyrings`、`usr/share/doc/git/contrib`，统一文件时间、所有者和权限，以 `gzip -1n` 压缩，最后再次核对整个镜像。

本次发布前在非提权 WSL 账户从空缓存取得了160 项打包输入及两份签名核验文件，再离线打包得到了与原题逐字节一致的开发镜像。没有在这一步运行 QEMU 构建、作答程序或正式评测。上游文件可用性及其他系统上的重建结果以实际校验为准。

## 移交作答环境

由主持人将核验成功的镜像提供给独立的作答账户只读使用。另将 [linux_workspace.py](linux_workspace.py) 和 [linux](linux) 原样复制到同一只读工具目录，随后按[展开、续做和收卷](../../系统优化.md#展开续做和收卷)设置该目录为 `CTL`。不要把仓库、下载缓存、评分材料或整套主持目录开放给答题 AI。Ubuntu 软件包的许可和版权说明随生成镜像保留在 `/usr/share/doc` 和 `/usr/share/common-licenses` 下。
