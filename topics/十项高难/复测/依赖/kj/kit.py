"""按上游固定提交还原驱动板随卷的九个文件，不运行答卷、求解器或判卷。"""
from contextlib import nullcontext
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile

import fetch_assets as assets


BASE = "statements/电子系统综合设计/kit/"
LINT = "tools/kschlint/"
POWER = "parts/symbols/power.kicad_sym"
HENRY = "tools/edge_bin/fasterhenry"
COMMIT = "97218e396de9a93d52de49a6710d4dcc0c1131c8"
LINTER = f"https://codeload.github.com/rashuky/kicad-sch-lint/zip/{COMMIT}"
SYMBOL = "https://gitlab.com/kicad/libraries/kicad-symbols/-/raw/10.0.9/power.kicad_symdir/PWR_FLAG.kicad_sym"
PINS = {
    POWER: (1863, "5308c8c77530d5ba458ca658925119069cb6cb8ad6fbf424d88afb1fdb4e3ef1"),
    LINT + "__init__.py": (108, "0f7e9c3e71e1e9cf3fc25442e2fcba7308ed4ee03117f1ffe73950b3258748a1"),
    LINT + "checks.py": (18581, "a61ae53969fe68b63454700306c635f279458a1b42d28d963512684a5349c09f"),
    LINT + "geom.py": (4888, "2f0d10492b6869dea5fc30280023af5bc54001c050ca0db8524ac35733a70137"),
    LINT + "model.py": (21303, "05b613b252407c2822291b195c0afa41fd7aedd5c495b155060bba0174ebf3b0"),
    LINT + "scene.py": (5834, "3608371cd4249ddce0a5c170f41562e7ab203e214ab79f0a200c113474616a4e"),
    LINT + "sexpr.py": (4995, "4b850a6879ac9fe8843bff9edd9f73b409fc6168186a03ae1073b8311922b1e2"),
    LINT + "textbox.py": (9526, "8b62bef3ddeec2848b241a134f49e082ecb871305c37e69610f7192c57861b59"),
    HENRY: (3846728, "fc6b506f3c73687c95fb5d3618dbbb9a8b937ac17586e53c65c71906f6b6eae6"),
}
FILES = {BASE + k: dict(path=BASE + k, stage="answer", bytes=n, sha256=d)
         for k, (n, d) in PINS.items()}

# 使用临时工具链，不要求 root 或向系统安装 Rust。不执行生成的 FasterHenry。
GUEST = r"""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.request import urlopen

if not os.getuid() or not os.geteuid() or os.uname().machine != "x86_64":
    sys.exit("FasterHenry 需要非 root 的 x86-64 Linux 环境")
for name in ("cc", "tar", "xz"):
    if not shutil.which(name, path="/usr/bin:/bin"):
        sys.exit("缺少构建工具 " + name)
host = "x86_64-unknown-linux-gnu"
packages = [
    ("rustc", "rustc", 78590076, "31a0d3ac9383dfdeb4fce86eeed5ade3230131c635264c0eab7252dbf235f28e"),
    ("rust-std", "rust-std-" + host, 29809088, "dd33653107c36e040082050d9e547e64dac5b456ba74069430d838c00c189a05"),
    ("cargo", "cargo", 10986096, "8e17624f3de39e079845bfb25ed15a042f4b50ceca78e37c56c4b9b15949b9f7"),
]
# Rust 会把 Cargo 注册库源码的绝对路径编入产物。只在这个位置新建目录，绝不复用旧内容。
home = Path("/var/tmp/edge-cargo-01a28944")
os.umask(0o077)
try:
    home.mkdir(mode=0o700)
except FileExistsError:
    sys.exit("固定 Cargo 构建目录已占用，请等待同一发行版的其他构建结束，或离线导入已验证的成品。")
try:
    with TemporaryDirectory(prefix="kj-build-", dir="/tmp") as tmp:
        work = Path(tmp)
        rust = work / "rust"
        rust.mkdir()
        env = dict(HOME=tmp, LANG="C.UTF-8", TMPDIR=tmp, PATH=str(rust/"bin")+":/usr/bin:/bin",
                   CARGO_HOME=str(home), CARGO_HTTP_TIMEOUT="60")
        for pkg, folder, size, digest in packages:
            stem = pkg + "-1.94.0-" + host
            archive = work / (stem + ".tar.xz")
            url = "https://static.rust-lang.org/dist/2026-03-05/" + archive.name
            with urlopen(url, timeout=90) as src, archive.open("xb") as dst:
                if not src.geturl().startswith("https://"):
                    sys.exit("Rust 下载来源必须使用 HTTPS")
                while block := src.read(1024 * 1024):
                    if dst.tell() + len(block) > size:
                        sys.exit("Rust 工具包长度异常")
                    dst.write(block)
            with archive.open("rb") as f:
                if archive.stat().st_size != size or hashlib.file_digest(f, "sha256").hexdigest() != digest:
                    sys.exit("Rust 工具包校验失败 " + pkg)
            subprocess.run(["tar", "--strip-components=2", "-xJf", archive, "-C", rust, stem + "/" + folder],
                           cwd=work, env=env, check=True, stdout=subprocess.DEVNULL)
        subprocess.run(["cargo", "install", "--locked", "fasterhenry-cli", "--version", "=0.2.0", "--jobs", "4"],
                       cwd=work, env=env, check=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
        exe = home / "bin/fasterhenry"
        if exe.stat().st_size != 3846728:
            sys.exit("FasterHenry 大小不符，检查 Ubuntu、GCC 和链接器")
        sys.stdout.buffer.write(exe.read_bytes())
finally:
    shutil.rmtree(home)
"""


def _build(destination, args):
    distro = args.distro
    if not distro or distro.startswith("-") or "\0" in distro:
        raise ValueError("请指定有效的 WSL 发行版")
    command = ["wsl.exe", "--distribution", distro, "--user", "nobody", "--cd", "/tmp",
               "--exec", "/usr/bin/python3", "-IB", "-c", GUEST]
    if sys.platform == "linux":
        command = ["/usr/bin/python3", "-IB", "-c", GUEST]
    run = subprocess.run(command, stdin=subprocess.DEVNULL, capture_output=True, timeout=900)
    if run.returncode:
        log = run.stderr or run.stdout
        detail = log.decode("utf-16-le" if b"\0" in log[:64] else "utf-8", errors="replace")
        raise ValueError("FasterHenry 编译失败 " + detail.strip()[-1000:])
    destination.write_bytes(run.stdout)


def _obtain(rel, spec, tmp, args):
    if args.source_dir:
        candidate = assets.target(args.source_dir, spec["path"])
        if candidate.is_file():
            return candidate
    if args.offline:
        raise FileNotFoundError("离线来源中没有同版文件")
    dst = tmp / Path(rel).name
    if args.mirror:
        try:
            assets.download([args.mirror.rstrip("/") + "/" + spec["path"]], dst, spec["bytes"], spec)
            return dst
        except (OSError, ValueError):
            dst.unlink(missing_ok=True)
    if rel == POWER:
        assets.download([SYMBOL], dst, spec["bytes"], spec)
    elif rel == HENRY:
        print("从 Rust 官方工具链和 crates.io 构建 FasterHenry，首次构建需下载约 120 MB 工具链。", flush=True)
        _build(dst, args)
    else:
        archive = tmp / "kschlint.zip"
        if not archive.exists():
            assets.download([LINTER], archive, 4 * 1024 * 1024)
        with ZipFile(archive) as z:
            name = f"kicad-sch-lint-{COMMIT}/kschlint/{dst.name}"
            info, = [item for item in z.infolist() if item.filename == name]
            if info.file_size > spec["bytes"]:
                raise ValueError("上游模块大小异常")
            # 随卷原件是 Windows 换行。只转换指定文件，不展开任意压缩包路径。
            dst.write_bytes(z.read(info).replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))
    return dst


def restore(topic: Path, args) -> None:
    errors = []
    with (nullcontext() if args.check else TemporaryDirectory(prefix="kj-kit-")) as temp:
        for rel in PINS:
            spec = FILES[BASE + rel]
            try:
                target = assets.target(topic, spec["path"])
                if target.exists():
                    assets.verify(target, spec)
                    continue
                if args.check:
                    raise FileNotFoundError("缺件")
                source = _obtain(rel, spec, Path(temp), args)
                assets.verify(source, spec)
                assets.install(source, target, spec)
            except (BadZipFile, OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
                errors.append(f"{rel}  {exc}")
    if errors:
        raise ValueError("电子题随卷依赖未齐。\n" + "\n".join(errors))
    print(f"电子题随卷依赖核对通过 {len(FILES)} 项。KJ 运行环境仍需单独准备。")
