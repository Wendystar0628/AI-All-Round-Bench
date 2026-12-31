"""还原系统优化随卷的上游原件，核对公开工程，不运行基准程序或答卷。"""

import argparse
from collections import defaultdict
import gzip
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
from tempfile import TemporaryDirectory

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import fetch_assets as assets


MANIFEST = Path(__file__).with_name("kit.json")
LOCK = "ab3dcbaa0c9406db3e0c53ef1b3ceb152fb9189d3def781bf013f05999dc71d1"
PATHS = "37885ec21bca589c001736d1ec5f3f48980ef2809d26b3db2a83f84b19df95a4"
ROOT = "statements/底层系统性能优化"
BASE = "底层系统性能优化.md"
SNAPSHOT = "https://snapshot.ubuntu.com/ubuntu/20261216T220000Z/"
ARCHIVE = "https://archive.ubuntu.com/ubuntu/"
PORTS = "https://ports.ubuntu.com/ubuntu-ports/"
BUILDS = {
    "array": ("projects/array/kit/baseline/bin/array", "projects/array/kit/sdk/libblosc2.a"),
    "release": ("projects/qemu/kit/baseline/bin/qemu-system-riscv64",),
    "fast": ("projects/qemu/kit/baseline-fast/bin/qemu-system-riscv64",),
}
QEMU_ALIASES = {
    BUILDS["release"][0]: "qemu-system-riscv64.release",
    BUILDS["fast"][0]: "qemu-system-riscv64.fast",
}
LOCAL_SCHEMA = "oneshot-qemu-local-1"


def manifest():
    if assets.checksum(MANIFEST) != LOCK:
        raise ValueError("系统优化随卷清单与发行版不一致")
    data = json.loads(MANIFEST.read_bytes())
    inventory = b"\0".join(k.encode("utf-8") for k in sorted(data["files"]))
    if len(data["files"]) != 93 or hashlib.sha256(inventory).hexdigest() != PATHS:
        raise ValueError("公开卷清单与 prepare_paper.py 的 93 项登记不符")
    return data


def original(name):
    return f"{ROOT}/{BASE if name == 'task.md' else name}"


def default_baselines(topic):
    """在检出目录旁保存基准，Windows 和挂载同一检出的 WSL 使用相同路径。"""
    repo = Path(topic).resolve().parents[1]
    return repo.with_name(repo.name + "-retest") / "software-baselines"


def installed_baselines(topic, folder=None):
    if folder is not None:
        return _location(topic, folder)
    default = default_baselines(topic)
    return _location(topic, default) if os.path.lexists(default) else None


def preparation_folder(topic, args):
    explicit = getattr(args, "local_baselines", None)
    if getattr(args, "try_qemu_build", False):
        if explicit is not None:
            raise ValueError("显式基准目录与原件试编不能同时使用")
        return None
    folder = installed_baselines(topic, explicit)
    if folder is not None or args.check:
        return folder
    # 已安装或离线提供的整套发行原件仍须精确核验。遇到残缺或冲突不得覆盖。
    if any(assets.target(topic, original(k)).exists() for k in QEMU_ALIASES):
        return None
    if args.source_dir:
        files = manifest()["files"]
        if all(local(args, k, files[k]) is not None for k in QEMU_ALIASES):
            return None
    return default_baselines(topic)


def local(args, name, spec):
    """同版专题目录、已展开的 paper 目录或独立文件。两个同名的模拟器另备独立别名。"""
    if args.source_dir:
        choices = [original(name), name, QEMU_ALIASES.get(name, Path(name).name)]
        for key in choices:
            path = assets.target(Path(args.source_dir), key)
            if path.is_file():
                assets.verify(path, spec)
                return path
    return None


def obtain(name, spec, args, work):
    path = local(args, name, spec)
    if path is not None:
        return path
    if args.offline:
        raise FileNotFoundError(f"离线目录缺少 {name}")
    if "url" in spec:
        urls = [spec["url"]]
    else:
        pool = spec["pool"]
        urls = [SNAPSHOT + pool, (PORTS if pool.endswith("_riscv64.deb") else ARCHIVE) + pool]
    dst = work / Path(name).name
    if args.mirror:
        urls.insert(0, args.mirror.rstrip("/") + "/" + dst.name)
    assets.download(urls, dst, spec["bytes"], spec)
    return dst


# 只用 Ubuntu 26.04 自带的 Python 与 dpkg-deb 读取已核验的软件包。
# 逐项传输固定长度的原始内容，不把归档内的路径或软链接写入文件系统。
_READ_DEB = """
from pathlib import Path
import struct
import subprocess
import sys
import tarfile
import tempfile
with tempfile.TemporaryDirectory(prefix="retest-deb-") as tmp:
    pkg = Path(tmp) / "origin.deb"
    pkg.write_bytes(sys.stdin.buffer.read())
    members = sys.argv[1:]
    data = {}
    with subprocess.Popen(["/usr/bin/dpkg-deb", "--fsys-tarfile", str(pkg)],
                          stdout=subprocess.PIPE) as proc:
        with proc.stdout, tarfile.open(fileobj=proc.stdout, mode="r|") as archive:
            for item in archive:
                if item.isfile() and item.name in members:
                    value = archive.extractfile(item).read()
                    if item.name == "./boot/vmlinuz-7.0.0-14-generic":
                        from compression.zstd import ZstdDecompressor
                        start, count = struct.unpack_from("<II", value, 8)
                        value = ZstdDecompressor().decompress(value[start:start+count])
                    data[item.name] = value
        if proc.wait():
            raise ValueError("dpkg-deb failed")
    for name in members:
        sys.stdout.buffer.write(data[name])
"""


def materialize(package, rows, args, work):
    cmd = ["/usr/bin/python3", "-IB", "-c", _READ_DEB, *(spec["member"] for _, spec in rows)]
    if os.name == "nt":
        cmd = ["wsl.exe", "-d", args.distro, "-u", "nobody", "--exec", *cmd]
    with package.open("rb") as src:
        result = subprocess.run(cmd, stdin=src, capture_output=True, timeout=150)
    if result.returncode:
        detail = result.stderr.decode("utf-8", errors="replace").strip()[-500:]
        raise ValueError(f"请核对 Ubuntu 26.04、Python 3.14 和 dpkg-deb。{detail}")
    raw = result.stdout
    cursor = 0
    outputs = []
    for name, spec in rows:
        kernel = name.endswith("/Image.gz")
        size = 48123904 if kernel else spec["bytes"]
        chunk = raw[cursor:cursor + size]
        cursor += size
        part = work / str(len(outputs))
        if kernel:
            if hashlib.sha256(chunk).hexdigest() != "362cdcf41e69977fb0b4403b7be3a89112e4e97d0a773fd442ede0322ec3885c":
                raise ValueError("RISC-V 内核与发行版不同")
            with part.open("wb") as dst, gzip.GzipFile(filename="", fileobj=dst, mode="wb",
                                                       compresslevel=6, mtime=0) as gz:
                gz.write(chunk)
        else:
            part.write_bytes(chunk)
        assets.verify(part, spec)
        outputs.append((part, name, spec))
    if cursor != len(raw):
        raise ValueError(f"{package.name} 提取的成员长度不符")
    return outputs


def compile_kit(mode, topic, files, args, *, local_out=None):
    folder = "array" if mode == "array" else "qemu"
    needed = BUILDS[mode]
    runner = MANIFEST.with_name("kit_build.py")
    cmd = ["/usr/bin/python3", "-IB", "-c", runner.read_text("utf-8"), mode]
    if os.name == "nt":
        cmd = ["wsl.exe", "-d", args.distro, "-u", "nobody", "--exec", *cmd]
    print(f"正在隔离构建 {mode}。只使用已核验的公开材料。", flush=True)
    with TemporaryDirectory(prefix="retest-compiler-") as tmp:
        work = Path(tmp)
        with tarfile.open(work / "inputs.tar", "w") as payload:
            for name, spec in files.items():
                if not name.startswith(f"projects/{folder}/"):
                    continue
                rel = name.split("/", 2)[2]
                if not rel.startswith(("kit/", "answer/build.sh")) or rel.startswith(("kit/guest/", "kit/public/")):
                    continue
                if any(name in items for items in BUILDS.values()):
                    continue
                source = assets.target(topic, original(name))
                assets.verify(source, spec)
                payload.add(source, arcname=rel, recursive=False)
        with (work / "inputs.tar").open("rb") as src:
            result = subprocess.run(cmd, stdin=src, capture_output=True, timeout=1200)
        if result.returncode:
            lines = result.stderr.decode("utf-8", errors="replace").partition("Traceback")[0]
            raise ValueError(f"{mode} 构建未完成，请检查 WSL 和工具链。{lines[-1300:]}")
        if local_out is not None:
            if mode not in ("fast", "release"):
                raise ValueError("只有模拟器的两份基准可作为本地变体")
            target = local_out / QEMU_ALIASES[needed[0]]
            with target.open("xb") as out:
                out.write(result.stdout)
            target.chmod(0o755)
            return
        pos = 0
        for i, name in enumerate(needed):
            spec = files[name]
            end = pos + spec["bytes"]
            candidate = work / str(i)
            candidate.write_bytes(result.stdout[pos:end])
            if end > len(result.stdout) or (i == len(needed) - 1 and end != len(result.stdout)):
                raise ValueError(f"{mode} 产物大小不符，不能替代原件。{result.stderr.decode(errors='replace')[-220:]}")
            if assets.checksum(candidate) != spec["sha256"]:
                raise ValueError(f"{name} 构建产物与原版摘要不符，实测 {assets.checksum(candidate)}。请核实工具链或提供同版原件")
            pos = end
        for i, name in enumerate(needed):
            dst = assets.target(topic, original(name))
            if not dst.exists():
                assets.install(work / str(i), dst, files[name])


def _unexpected(topic, files):
    paper = assets.target(topic, ROOT)
    for task in ("qemu", "array"):
        folder = assets.target(paper, f"projects/{task}")
        for path in folder.rglob("*"):
            key = path.relative_to(paper).as_posix()
            if path.is_symlink() or path.is_junction() or (path.is_file() and key not in files):
                yield f"{key}  发行卷外项目或链接，请使用干净副本"


def _check_inputs(topic, files, *, new=False):
    """两份模拟器另验，其他 91 项和公开目录结构始终按原件核对。"""
    for name, spec in files.items():
        path = assets.target(topic, original(name))
        if name in QEMU_ALIASES:
            if new and path.exists():
                raise ValueError(f"不能在已有基准的工程上创建本地卷，请使用独立干净副本。{name}")
        else:
            assets.verify(path, spec)
    for error in _unexpected(topic, files):
        raise ValueError(error)


def _location(topic, folder):
    folder = Path(folder).absolute()
    if folder.is_symlink() or folder.is_junction() or folder.resolve().is_relative_to(Path(topic).resolve()):
        raise ValueError("请使用专题目录外的独立本地基准目录，不使用符号链接或联接点")
    return folder.resolve()


def _record(folder):
    entries = {}
    for name, filename in QEMU_ALIASES.items():
        path = assets.target(folder, filename)
        if not path.is_file():
            raise FileNotFoundError(f"缺少本地基准 {filename}")
        with path.open("rb") as src:
            head = src.read(20)
        if head[:6] != b"\x7fELF\x02\x01" or head[18:20] != b"\x3e\x00":
            raise ValueError(f"{filename} 应是 x86-64 Linux ELF 程序")
        entries[name] = {"filename": filename, "bytes": path.stat().st_size, "sha256": assets.checksum(path)}
    if len({item["sha256"] for item in entries.values()}) != len(entries):
        raise ValueError("快编及 Release 两份本地基准意外相同")
    return {"schema": "oneshot-qemu-local-1", "kind": "local", "kit_sha256": LOCK,
            "builder_sha256": assets.checksum(MANIFEST.with_name("kit_build.py")),
            "pythonhashseed": 0, "files": entries}


def _write_record(folder):
    record = _record(folder)
    with (folder / "baselines.json").open("x", encoding="utf-8", newline="\n") as out:
        json.dump(record, out, indent=2, ensure_ascii=False)
        out.write("\n")


def load_local(topic: Path, folder: Path) -> dict:
    """只读核对本地基准及原版材料，供本地卷的部署入口单独调用。"""
    topic = Path(topic)
    folder = _location(topic, folder)
    recorded = json.loads(assets.target(folder, "baselines.json").read_bytes())
    actual = _record(folder)
    if recorded != actual:
        raise ValueError("本地基准、构建器或随卷清单与本次构建记录不符，请核实来源和发行版")
    _check_inputs(topic, manifest()["files"])
    result = {}
    for name, spec in actual["files"].items():
        staged = assets.target(topic, original(name))
        if staged.exists():
            assets.verify(staged, spec)
        result[name] = {"path": str(folder / spec["filename"]),
                        "bytes": spec["bytes"], "sha256": spec["sha256"]}
    return result


def build_local(topic: Path, folder: Path, distro="Ubuntu") -> dict:
    """在新目录生成独立基准。不把本地程序放入随卷目录。"""
    topic = Path(topic)
    folder = _location(topic, folder)
    if folder.exists():
        raise FileExistsError(f"本地基准输出目录已存在，请换用新目录。{folder}")
    files = manifest()["files"]
    _check_inputs(topic, files, new=True)
    folder.mkdir(parents=True)
    for mode in ("release", "fast"):
        compile_kit(mode, topic, files, argparse.Namespace(distro=distro), local_out=folder)
    _write_record(folder)
    return load_local(topic, folder)


def restore(topic: Path, args) -> dict | None:
    data = manifest()
    files = data["files"]
    folder = preparation_folder(topic, args)
    derived = defaultdict(list)
    pending = set()
    errors = []
    for name, spec in files.items():
        if folder is not None and name in QEMU_ALIASES:
            continue
        try:
            path = assets.target(topic, original(name))
            if path.exists():
                assets.verify(path, spec)
            elif args.check:
                raise FileNotFoundError("缺件")
            elif "url" in spec or "pool" in spec:
                print("还原", name, flush=True)
                with TemporaryDirectory(prefix="retest-kit-") as tmp:
                    source = obtain(name, spec, args, Path(tmp))
                    assets.install(source, path, spec)
            elif "package" in spec:
                source = local(args, name, spec)
                if source:
                    assets.install(source, path, spec)
                else:
                    derived[spec["package"]].append((name, spec))
            elif mode := next((m for m, names in BUILDS.items() if name in names), None):
                source = local(args, name, spec)
                if source:
                    assets.install(source, path, spec)
                elif name in QEMU_ALIASES and args.mirror and not args.offline:
                    url = args.mirror.rstrip("/") + "/" + name
                    print("核验指定镜像中的同版程序", name, flush=True)
                    with TemporaryDirectory(prefix="retest-qemu-") as tmp:
                        src = Path(tmp) / QEMU_ALIASES[name]
                        assets.download([url], src, spec["bytes"], spec)
                        assets.install(src, path, spec)
                else:
                    pending.add(mode)
            else:
                raise FileNotFoundError("请从同版仓库或题包恢复")
        except (OSError, ValueError) as exc:
            errors.append(f"{name}  {exc}")

    for key, rows in derived.items():
        try:
            with TemporaryDirectory(prefix="retest-guest-") as tmp:
                work = Path(tmp)
                if key not in data["inputs"]:
                    pkg = assets.target(topic, original(key))
                    assets.verify(pkg, files[key])
                else:
                    spec = data["inputs"][key]
                    pkg = obtain(Path(spec["pool"]).name, spec, args, work)
                print("提取", pkg.name, flush=True)
                for src, name, spec in materialize(pkg, rows, args, work):
                    assets.install(src, assets.target(topic, original(name)), spec)
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            errors.append(f"{key}  {exc}")

    errors.extend(_unexpected(topic, files))
    if not errors:
        for mode in BUILDS:
            if mode in pending:
                if mode != "array" and not getattr(args, "try_qemu_build", False):
                    key = BUILDS[mode][0]
                    errors.append(f"缺少 {key}。当前工程只有部分基准。请在干净检出中执行 "
                                  "prepare.py --task software，自动编译并登记两份 QEMU。")
                    continue
                try:
                    compile_kit(mode, topic, files, args)
                except (OSError, ValueError, subprocess.SubprocessError) as exc:
                    errors.append(str(exc))
    if errors:
        for error in errors:
            print(error, file=sys.stderr)
        raise ValueError(f"系统优化公开卷有 {len(errors)} 项未通过，保留原件，见 linux/随卷依赖.md")
    if folder is not None:
        if folder.exists() or args.check:
            result = load_local(topic, folder)
        else:
            result = build_local(topic, folder, args.distro)
        print(f"已核对 91 项随卷材料及两份本机基准。构建记录位于 {folder}")
        return result
    print("系统优化公开卷 93 项路径、大小和 SHA-256 均与原版一致。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["build-local", "check-local"])
    parser.add_argument("--out", type=Path, required=True, help="专题外的本地基准目录")
    parser.add_argument("--distro", default="Ubuntu", help="Windows 端调用的 WSL 发行版")
    args = parser.parse_args()
    topic = MANIFEST.parents[3]
    if args.mode == "build-local":
        result = build_local(topic, args.out, args.distro)
    else:
        result = load_local(topic, args.out)
    print("已核对 91 项原版材料。下列本地基准仅供本地卷采用，未安装到题包。")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        sys.exit(f"本地基准准备未完成。{exc}")
