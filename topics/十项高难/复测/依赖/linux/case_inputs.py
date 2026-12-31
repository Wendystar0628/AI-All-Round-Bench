"""在 WSL 中准备独立制题所需的公开原料，不生成试卷、不运行客体或答卷。"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import file_digest
from http.client import HTTPException
import importlib.util
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


HERE = Path(__file__).resolve().parent
TOPIC = HERE.parents[2]
REPO = TOPIC.parents[1]
STANFORD = "https://graphics.stanford.edu/data/voldata/"
SNAPSHOT = "https://snapshot.ubuntu.com/ubuntu/20261216T220000Z/"
CT = {"CThead.tar.gz": 7304369, "CThead.info": 411, "Announcement": 2906}
INDEX = {
    "riscv64.Release": ("InRelease", 135549,
                        "45f95ce276cdba3e41870516a130e03c58b8b7a79e9546b0efe9e526d255740c"),
    "riscv64.xz": ("main/binary-riscv64/Packages.xz", 1377828,
                   "64ddb7e26178bf66aca9d48df411f0b0744aabf7b52bd9def61eaf8b614c59d2"),
}


def trusted(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class HttpsOnly(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        url = urlsplit(newurl)
        if url.scheme != "https" or not url.hostname or url.username is not None:
            raise ValueError("仅允许不含凭据的 HTTPS 重定向")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def digest(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def verify(path, size, sha):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_size != size or digest(path) != sha:
        raise ValueError(f"文件类型、大小或摘要错误，保留原件 {path}")


def fetch(url, dest, size):
    opener = build_opener(HttpsOnly())
    for attempt in range(2):
        try:
            request = Request(url, headers={"Accept-Encoding": "identity"})
            with opener.open(request, timeout=60) as stream, dest.open("xb") as out:
                if stream.status != 200:
                    raise ValueError(f"上游未返回完整文件 {url}")
                while block := stream.read(1 << 20):
                    if out.tell() + len(block) > size:
                        raise ValueError(f"数据超过登记长度 {url}")
                    out.write(block)
            return
        except (OSError, HTTPException):
            if attempt:
                raise
            dest.unlink(missing_ok=True)


def prepare(args):
    root = args.dir.absolute()
    if root.resolve().is_relative_to(REPO):
        raise ValueError("请指定仓库外的独立原料目录")
    if args.source_dir and not args.source_dir.is_dir() and not args.check:
        raise ValueError("--source-dir 应指向已有原料目录")
    for path in (root, root / "datasets", root / "packages"):
        if path.is_symlink():
            raise ValueError(f"拒绝使用链接作为输出目录 {path}")
        if not args.check:
            path.mkdir(mode=0o700, parents=True, exist_ok=True)
        if not path.is_dir():
            raise ValueError(f"缺少原料目录 {path}")

    def install(group, name, size, sha, *, url=None, builtin=None):
        if not name or Path(name).name != name or name in (".", ".."):
            raise ValueError("原料名异常")
        dst = root / group / name
        if args.check or os.path.lexists(dst):
            verify(dst, size, sha)
            return
        source = builtin
        if source is None and args.source_dir:
            for candidate in (args.source_dir / group / name, args.source_dir / name):
                if os.path.lexists(candidate):
                    source = candidate
                    break
        with TemporaryDirectory(prefix=".input-", dir=dst.parent) as folder:
            stage = Path(folder) / "file"
            if source is not None:
                verify(source, size, sha)
                shutil.copyfile(source, stage)
            elif args.offline:
                raise FileNotFoundError(f"离线原料缺失 {group}/{name}")
            else:
                fetch(url, stage, size)
            verify(stage, size, sha)
            os.link(stage, dst)  # 不覆盖已存在的文件。

    # 原料目录可来自外部介质。校验程序只从本次检出的受信仓库加载。
    ct = trusted("ct_check", HERE / "case_sources/verify.py")
    rv = trusted("rv_packages", TOPIC / "grading/底层系统性能优化/qemu_cases/packages.py")
    for name in ("verify.py", "README.md"):
        src = HERE / "case_sources" / name
        install("datasets", name, src.stat().st_size, digest(src), builtin=src)
    for name, size in CT.items():
        install("datasets", name, size, ct.FILES[name], url=STANFORD + name)
    ct.ROOT = root / "datasets"
    ct.extract_volume()
    print("CThead 原始文件、来源说明、校验脚本与转换后的数据均已核对。", flush=True)

    cache = root / "packages"
    for name, (suffix, size, sha) in INDEX.items():
        install("packages", name, size, sha, url=rv.BASE + "/dists/resolute/" + suffix)
    # 原制盘工具检查 InRelease 的发行签名和压缩索引摘要。包名及散列只取自签名索引。
    pool = rv.index(cache)
    names = list(dict.fromkeys(rv.CORE + rv.GCC + rv.PYTHON))
    if len(names) != 31:
        raise ValueError("RISC-V 软件包清单与当前制盘工具不一致")

    def package(key):
        row = pool[key]
        filename = row["Filename"]
        if not filename.startswith("pool/") or ".." in Path(filename).parts:
            raise ValueError("Ubuntu 软件包路径不符")
        name = Path(filename).name
        try:
            install("packages", name, int(row["Size"]), row["SHA256"], url=SNAPSHOT + filename)
        except (OSError, HTTPException):
            if args.offline or args.check or os.path.lexists(cache / name):
                raise
            install("packages", name, int(row["Size"]), row["SHA256"], url=rv.BASE + "/" + filename)
        rv.resolve(cache, pool, key, fetch=False)

    errors = []
    with ThreadPoolExecutor(max_workers=4) as workers:
        jobs = [(key, workers.submit(package, key)) for key in names]
        for i, (key, job) in enumerate(jobs, 1):
            try:
                job.result()
            except (OSError, ValueError, HTTPException) as exc:
                errors.append(key)
                print(f"{key} 未完成，{exc}", file=sys.stderr)
            if i % 10 == 0 or i == len(jobs):
                print(f"RISC-V 开发包已检查 {i}/{len(jobs)}，异常 {len(errors)}", flush=True)
    if errors:
        raise ValueError("缺件或内容不符，保留通过项。" + "、".join(errors))
    print(f"原料核验通过。数组输入在 {ct.ROOT}，整机软件包在 {cache}。尚未制卷。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dir", required=True, type=Path, help="仓库外的原料目录")
    parser.add_argument("--offline", action="store_true", help="仅复用本地原料")
    parser.add_argument("--source-dir", type=Path, help="已有 datasets/、packages/ 或平铺原件的目录")
    parser.add_argument("--check", action="store_true", help="只读检查 --dir 下已有文件，不下载或还原")
    args = parser.parse_args()
    if sys.platform != "linux" or sys.version_info < (3, 11):
        parser.error("请在 Linux 或 WSL 中使用 Python 3.11 以上版本")
    os.umask(0o077)
    prepare(args)


if __name__ == "__main__":
    try:
        main()
    except (OSError, HTTPException, ValueError, KeyError, subprocess.CalledProcessError) as exc:
        sys.exit(f"制题原料准备未完成。{exc}")
