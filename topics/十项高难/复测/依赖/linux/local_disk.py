"""在独立 Linux 评分机自建一套本地卷。仅用公开工程、全量生成器和标准对照，不读取答卷。"""
import argparse
import ctypes
import fcntl
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
TOPIC = HERE.parents[2]
GRADE = TOPIC / "grading/底层系统性能优化"
sys.path[:0] = [str(GRADE), str(HERE.parents[1])]
from 依赖.linux import kit
from measurement import CPUS, ext4, read, save
from scoring import check, WEIGHTS
import freeze
import judge
import prepare_paper as paper
import reference_measurements as refs


def validate_location(path):
    check(path.is_absolute() and path.resolve() == path and not any(
        c.isspace() or c in ",:" for c in str(path)), "请使用无空格、冒号、逗号或链接的 Linux 绝对路径")
    for other in (judge.DISK, TOPIC.parents[1]):
        check(not path.is_relative_to(other) and not other.is_relative_to(path),
              "请在仓库、已有原版评分盘之外创建本机新卷")
    return path


def check_machine():
    check(sys.platform == "linux" and os.geteuid() == 0, "请在独立评分机用管理员账户执行")
    check(set(map(int, CPUS.split(","))) <= os.sched_getaffinity(0), "缺少标准判卷所用的 CPU 编号")
    check(Path("/sys/fs/cgroup/cgroup.controllers").is_file() and Path("/run/systemd/system").is_dir(),
          "需要 systemd 和 cgroup v2")


def check_generators():
    check(sys.version_info >= (3, 14), "制卷需 Ubuntu 26.04 的 Python 3.14 和 compression.zstd")
    from compression import zstd
    check(hasattr(zstd, "compress") and ctypes.CDLL("libzstd.so.1").ZSTD_versionNumber() == 10507,
          "整机真值需要 Zstandard 1.5.7")
    check(hasattr(ctypes.CDLL("libcrypto.so.3"), "EVP_DigestSqueeze"), "数组生成需要 OpenSSL 3.3 以上")
    tools = "gcc g++ ar clang ld.lld dpkg-deb mke2fs ionice tar xz gzip gpgv cmake ninja".split()
    absent = [cmd for cmd in tools if not shutil.which(cmd)]
    check(not absent, "缺少制题工具 " + "、".join(absent))
    check("riscv64" in subprocess.check_output(["clang", "--print-targets"], text=True),
          "Clang 缺少 RISC-V 64 位目标")


def public_identity(folder):
    files = kit.manifest()["files"].copy()
    folder = kit.installed_baselines(TOPIC, folder)
    if folder:
        files.update(kit.load_local(TOPIC, folder))
    for name, spec in files.items():
        kit.assets.verify(kit.assets.target(TOPIC, kit.original(name)), spec)
    return {"scope": "probe", "kind": "local", "root_inputs": kit.LOCK,
            "programs": {name: files[name]["sha256"] for name in kit.QEMU_ALIASES}}


def generate(root, inputs, kind):
    paper.resources()
    if kind == "paper":
        paper.paper(root)
    elif kind == "array":
        paper.array(root, inputs / "datasets")
    elif kind == "qemu":
        # 四核客体验真会同时运行四个虚拟处理器。制盘不采集计分时间。
        os.sched_setaffinity(0, list(map(int, CPUS.split(",")[:4])))
        paper.qemu(root, inputs / "packages")
    else:
        raise ValueError("未知制卷步骤")


def prepare(root, inputs, local):
    # 新卷使用单独目录。不在出错后刷新半成品或自动重抽随机输入。
    check(not root.exists(), "已有目录不会改写。制卷完成后可用 finish 继续标定，或用 check 核验")
    check_generators()
    inputs = inputs.resolve(strict=True)
    subprocess.run([sys.executable, "-IB", HERE / "case_inputs.py", "--dir", inputs, "--check"], check=True)
    identity = public_identity(local)
    ext4(root.parent)
    root.mkdir(mode=0o700)
    save(root / "local-paper.json", identity)
    for kind in ("paper", "array", "qemu"):
        print("正在制作", kind, flush=True)
        # 在子进程单独设定制卷优先级与地址空间上限，不把单核限制带入标定。
        subprocess.run([sys.executable, "-IBu", HERE / "local_disk.py", "_generate",
                        "--root", root, "--inputs", inputs, "--step", kind], check=True)


def verify_array_files(directory):
    """逐个流式读取，避免把整卷装入内存。"""
    from array_cases import list_cases, metadata
    for key in list_cases(directory):
        row = metadata(directory, key)
        for name in ("source", "patches", "sessions"):
            path = directory / key / (name + (".json" if name == "sessions" else ".raw"))
            check(path.is_file() and path.resolve() == path, f"数组文件缺失或含链接 {path}")
            with path.open("rb") as stream:
                check(hashlib.file_digest(stream, "sha256").hexdigest() == row[name + "_sha256"],
                      f"数组输入与本机清单不符 {path}")
                if hasattr(os, "posix_fadvise"):
                    os.posix_fadvise(stream.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)


def prepared(root, local):
    ext4(root)
    check(root.stat().st_uid == 0 and root.stat().st_mode & 0o777 == 0o700,
          "请使用仅评分管理员可访问的制卷目录")
    check(read(root / "local-paper.json") == public_identity(local), "本机新卷与当前工程的来源不符")
    paper.verify_paper(root)
    paper.verify_qemu(root)
    check(paper.array_summary(root / "array-formal") == read(root / "array-v6.json"),
          "数组工作量或已重放的运行清单发生变化")
    verify_array_files(root / "array-formal")


def finish(root):
    target = root / "aa/frozen.json"
    if not target.exists():
        for task, stages in WEIGHTS.items():
            for stage in stages:
                print("采集标准对照", task, stage, flush=True)
                refs.collect(root, task, stage)
        config, proof = freeze.compile_all(root, ["primary"], local=True)
        save(root / "aa/theory.json", proof)
        save(target, config)
    config = freeze.verify(target, root / "paper")
    check(config.get("mode") == "local-published", "本机卷必须使用公开计分目标")
    table = root / "计分表.md"
    if not table.exists():
        table.write_text(freeze.table(config), encoding="utf-8")
    print("本机新卷已核验，后续答卷共用此目录。", root)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("build", "prepare", "finish", "check", "_generate"))
    parser.add_argument("--root", default=Path("/var/tmp/oneshot-local-paper-01"), type=Path,
                        help="本机评分盘目录，默认 /var/tmp/oneshot-local-paper-01")
    parser.add_argument("--inputs", type=Path, default=Path("/var/tmp/oneshot-local-inputs"),
                        help="制题原料目录，默认 /var/tmp/oneshot-local-inputs")
    parser.add_argument("--local-baselines", type=Path, help="自定义基准目录，默认沿用准备工具的目录")
    parser.add_argument("--step", choices=("paper", "array", "qemu"), help=argparse.SUPPRESS)
    args = parser.parse_args()
    os.umask(0o077)
    root = validate_location(args.root)
    check_machine()
    if args.action == "_generate":
        check((root / "local-paper.json").is_file() and args.inputs and args.step, "须先建立本机新卷")
        return generate(root, args.inputs, args.step)
    with Path("/run/lock/extreme-opt.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.action == "build" and (root / "aa/frozen.json").is_file():
            print("已存在冻结配置，核对并复用本机评分盘。")
            args.action = "check"
        if args.action in ("build", "prepare"):
            prepare(root, args.inputs, args.local_baselines)
        prepared(root, args.local_baselines)
        if args.action in ("build", "finish"):
            finish(root)
        elif args.action == "check":
            config = freeze.verify(root / "aa/frozen.json", root / "paper")
            check(config.get("mode") == "local-published", "本机卷必须使用公开计分目标")
            print("本机新卷和标尺已通过核对。", root)
        else:
            print("已制卷和重放，尚需 finish 标定。", root)


if __name__ == "__main__":
    try:
        main()
    except (KeyError, OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        sys.exit(f"本机新卷准备未完成。{exc}")
