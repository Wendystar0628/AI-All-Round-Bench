"""WSL child for auto_software. Uses only the two public, unmodified baselines."""
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile


def stage(src, dest):
    # Do not copy answers, existing caches, private grading inputs or a full QEMU build.
    paths = ("qemu/kit/baseline", "qemu/kit/guest", "qemu/kit/public", "qemu/kit/check",
             "qemu/kit/setup-guest", "array/kit/baseline", "array/kit/check",
             "array/kit/public", "array/kit/sdk")
    hashes = {}
    for part in paths:
        source = src / part
        if not source.exists():
            raise ValueError(f"缺少公开材料 {part}")
        files = sorted(source.rglob("*")) if source.is_dir() else [source]
        for file in files:
            if file.is_symlink() or file.resolve() != file.absolute():
                raise ValueError(f"公开材料路径不应经过链接 {file}")
            if file.is_dir() or "__pycache__" in file.parts or file.suffix in (".pyc", ".raw"):
                continue
            if file.name in ("Image", "initramfs.cpio.gz"):
                continue
            rel = file.relative_to(src)
            out = dest / rel
            out.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(file, out)
            with out.open("rb") as f:
                hashes[str(rel)] = hashlib.file_digest(f, "sha256").hexdigest()
    for exe in ("qemu/kit/baseline/bin/qemu-system-riscv64", "array/kit/baseline/bin/array",
                "array/kit/sdk/public_exec"):
        (dest / exe).chmod(0o755)
    return hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()


def run(cwd, *argv, timeout=210):
    proc = subprocess.run(argv, cwd=cwd, capture_output=True, timeout=timeout, stdin=subprocess.DEVNULL,
                          env={"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8",
                               "HOME": str(cwd), "PYTHONDONTWRITEBYTECODE": "1"})
    if proc.returncode:
        detail = (proc.stderr or proc.stdout)[-900:].decode("utf-8", "replace")
        raise ValueError(f"{' '.join(argv)} 退出 {proc.returncode}，{detail}")
    return proc.stdout.decode("utf-8")


def collect():
    if os.getuid() == 0 or platform.machine() != "x86_64" or sys.version_info < (3, 11):
        raise ValueError("需普通账户、x86-64 WSL、Python 3.11+")
    available = sorted(os.sched_getaffinity(0))
    if len(available) < 8:
        raise ValueError("作答 WSL 可用逻辑处理器不足 8 个")
    groups = [available[:8]]
    if len(available) >= 15:
        groups.append(available[:15:2])
    with tempfile.TemporaryDirectory(prefix="oneshot-public-", dir="/var/tmp") as tmp:
        dest = Path(tmp)
        materials = stage(Path.cwd(), dest)
        qemu, array = dest / "qemu", dest / "array"
        run(qemu, "/bin/bash", "kit/setup-guest", timeout=120)
        # The disk headers have random UUIDs. Fingerprint the guest executable instead.
        compiler = run(qemu, "clang", "--version").splitlines()[0]
        guest = (qemu / "kit/guest/initramfs.cpio.gz").read_bytes()
        payload = {"materials": materials, "compiler": compiler,
                   "guest_sha256": hashlib.sha256(guest).hexdigest(),
                   "python": platform.python_version(), "kernel": platform.release(),
                   "available": available, "groups": groups, "rounds": []}
        q = ("python3", "-IB", "kit/check", "boot", "smp", "pages", "mixed", "switch",
             "--release", "--baseline", "--json")
        a = ("python3", "-IB", "kit/check", "planes", "stations", "revisit", "patches",
             "--baseline", "--json")
        # Reverse both group order and project order every other round.
        for n in range(3):
            for cpus in (groups if n % 2 == 0 else groups[::-1]):
                os.sched_setaffinity(0, cpus)
                if sorted(os.sched_getaffinity(0)) != cpus:
                    raise ValueError("WSL 核集合未生效")
                row = {"cpus": cpus, "round": n + 1}
                commands = [(qemu, q), (array, a)]
                for cwd, argv in (commands if n % 2 == 0 else commands[::-1]):
                    if cwd == qemu:
                        # WSL returns idle memory to Windows. An uncounted boot takes it back first,
                        # otherwise the timed boot randomly includes about 0.3 s of page allocation.
                        run(qemu, *q[:3], "boot", *q[-3:])
                    row[cwd.name] = json.loads(run(cwd, *argv))
                payload["rounds"].append(row)
        return payload


if __name__ == "__main__":
    if sys.argv[1:] != ["public-baselines"]:
        raise SystemExit("请由 auto_software 发起公开样例测量")
    print(json.dumps(collect(), allow_nan=False))
