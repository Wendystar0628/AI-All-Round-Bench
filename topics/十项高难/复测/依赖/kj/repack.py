"""在 Linux 上从已获授权的本地材料复原 KJ 离线包。只核验和打包。"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile


TOPIC = Path(__file__).resolve().parents[3]
RUNTIME = TOPIC / "statements/电子系统综合设计/kit/tools/runtime.json"
RELEASE = "592a0b00f8c2ae2fad18034922ff380bc75d1e92ca66c4dce2cfd2bd365b169d"
PREVIOUS = "0f111357d61b9a9923ff8459f5be99b40cbe711180a7174a48d4b28bdd749716"
COMPONENTS = {
    "opt/py/bridge.so": (0o755, "b26582b12a4e274cfedb65858433eae0289f5c2305e4a96a898369475cde4194"),
    "usr/bin/ngspice": (0o755, "ac49fa6c39b32cbef7686199bc22ed95d5f5d89327ac06b6586cb4fc49d4c2e2"),
    "usr/lib/x86_64-linux-gnu/libngspice.so.0":
        (0o644, "89c98360cca90b46ed099bf2912d981bfe24d336716e283721a3eec9555dff25"),
}
ENV = {"LC_ALL": "C", "PATH": "/usr/bin:/bin"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(path, expected):
    require(stat.S_ISREG(path.lstat().st_mode), f"需要普通文件 {path}")
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    require(digest == expected, f"{path.name} 摘要不匹配，实际 {digest}，需要 {expected}")


def upgrade(previous, components, scratch):
    """只在独立目录解开摘要已经核实的前代包。"""
    archive = scratch / "previous.tar.gz"
    require(stat.S_ISREG(previous.lstat().st_mode), "前代包须为普通文件")
    shutil.copyfile(previous, archive)
    verify(archive, PREVIOUS)
    root = scratch / "root"
    root.mkdir(mode=0o700)
    subprocess.run(["tar", "--no-same-owner", "--same-permissions", "-xzf", archive, "-C", root],
                   check=True, env=ENV)
    for name, (mode, digest) in COMPONENTS.items():
        target = root / name
        require(target.resolve(strict=True) == target and stat.S_ISREG(target.lstat().st_mode),
                f"前代包中目标文件异常 {name}")
        source = components / target.name
        require(stat.S_ISREG(source.lstat().st_mode), f"请提供普通文件 {source}")
        shutil.copyfile(source, target)
        target.chmod(mode)
        verify(target, digest)
    return root


def pack(root, archive):
    require(stat.S_IMODE(root.stat().st_mode) == 0o700,
            "原始 root 目录权限应为 0700。请在 Linux 文件系统的独立副本中恢复权限")
    for name, (_, digest) in COMPONENTS.items():
        member = root / name
        require(member.resolve(strict=True) == member, f"组件路径含链接 {name}")
        verify(member, digest)
    # 与 authoring 中的发行命令保持一致，不继承 TAR_OPTIONS 或 GZIP。
    command = ["tar", "--sort=name", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner",
               "--format=gnu", "-C", root, "-cf", "-", "."]
    with archive.open("xb") as output, subprocess.Popen(command, stdout=subprocess.PIPE, env=ENV) as tar:
        try:
            gzip = subprocess.run(["gzip", "-1n"], stdin=tar.stdout, stdout=output, env=ENV)
        finally:
            tar.stdout.close()
        gzip.check_returncode()
        require(tar.wait() == 0, "tar 未完整读取源目录")
    verify(archive, RELEASE)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    origin = parser.add_mutually_exclusive_group(required=True)
    origin.add_argument("--root", type=Path, help="本版已解包根目录，直接包含 usr 和 opt")
    origin.add_argument("--previous", type=Path, help="前代 0f111357d61b9a99.tar.gz")
    parser.add_argument("--components", type=Path, help="从前代升级时指定含三个已构建组件的目录")
    parser.add_argument("--out-dir", required=True, type=Path, help="归档输出目录，不覆盖已有文件")
    args = parser.parse_args()
    require(sys.platform == "linux" and sys.version_info >= (3, 11), "请用 Linux/WSL 的 Python 3.11 或更高版本")
    require(bool(args.previous) == bool(args.components), "--previous 和 --components 必须一起指定")
    require(json.loads(RUNTIME.read_bytes())["sha256"] == RELEASE, "题包与复原脚本的版本不一致")
    output = args.out_dir.resolve()
    result = output / (RELEASE[:16] + ".tar.gz")
    root = args.root.resolve(strict=True) if args.root else None
    materials = root if root else args.components.resolve(strict=True)
    require(materials.is_dir() and not output.is_relative_to(materials), "输出位置须在输入目录外")
    require(not os.path.lexists(result), f"不覆盖已有目标 {result}")
    output.mkdir(parents=True, exist_ok=True)
    # 将暂存区建在 Linux 输出目录中，保证权限、符号链接和无覆盖硬链接可用。
    with tempfile.TemporaryDirectory(prefix=".kj-repack-", dir=output) as tmp:
        scratch = Path(tmp)
        if root is None:
            root = upgrade(args.previous, materials, scratch)
        archive = scratch / "release.tar.gz"
        pack(root, archive)
        archive.chmod(0o600)
        os.link(archive, result)
    print(f"已核验 {result}\nSHA-256 {RELEASE}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as exc:
        sys.exit(f"KJ 复原未完成。{exc}")
