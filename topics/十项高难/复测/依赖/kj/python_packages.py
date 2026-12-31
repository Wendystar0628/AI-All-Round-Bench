"""从 PyPI 核验并还原 KJ 的 Python 和 Gmsh 文件，不导入或执行任何下载包。"""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import http.client
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import urllib.request
from zipfile import BadZipFile, ZipFile


HERE = Path(__file__).resolve().parent
WHEELS = HERE / "python_packages.json"
PACKAGES_HASH = "de796d7f1c4d7727e6f3d1138777467c31fb21f1b7dd011da3cf9909a8d33be1"
EXTERNAL = {"_pcbnew.so", "pcbnew.py", "bridge.so"}


def verify(path, size, expected):
    info = path.lstat()
    if stat.S_ISREG(info.st_mode) and info.st_size == size:
        with path.open("rb") as src:
            if hashlib.file_digest(src, "sha256").hexdigest() == expected:
                return
    raise ValueError(f"文件与登记的大小或 SHA-256 不符，保留原文件 {path}")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(cache, package, offline):
    name = package["file"]
    output = cache / name
    if os.path.lexists(output):
        verify(output, package["bytes"], package["sha256"])
        return output
    if offline:
        raise ValueError(f"离线缓存缺少 {name}")
    with tempfile.TemporaryDirectory(dir=cache) as temp:
        part = Path(temp) / name
        with urllib.request.build_opener(NoRedirect).open(package["url"], timeout=90) as src:
            if src.status != 200:
                raise ValueError(f"未取得完整文件 {name}")
            with part.open("xb") as dst:
                while chunk := src.read(1024**2):
                    if dst.tell() + len(chunk) > package["bytes"]:
                        raise ValueError(f"下载超出登记大小 {name}")
                    dst.write(chunk)
        verify(part, package["bytes"], package["sha256"])
        os.link(part, output)
    return output


def download(cache, offline=False, jobs=3):
    """缓存带完整原始文件名的 17 个 wheel，按登记顺序返回路径。"""
    cache = Path(cache)
    if cache.is_symlink() or cache.resolve().is_relative_to(HERE.parents[4]):
        raise ValueError("请使用仓库外、无符号链接的缓存目录")
    if not offline:
        cache.mkdir(parents=True, exist_ok=True, mode=0o700)
    verify(WHEELS, WHEELS.stat().st_size, PACKAGES_HASH)
    packages = json.loads(WHEELS.read_bytes())
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        files = list(pool.map(lambda p: fetch(cache, p, offline), packages))
    print(f"PyPI 归档核对通过 {len(files)}/{len(packages)}", flush=True)
    return files


def ensure_dir(path, mode):
    if not os.path.lexists(path):
        path.mkdir()
        path.chmod(mode)
    st = path.lstat()
    if not stat.S_ISDIR(st.st_mode) or stat.S_IMODE(st.st_mode) != mode:
        raise ValueError(f"目录类型或权限不符 {path}")


def put(path, data, row):
    mode, size, digest = row
    if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Python 包内容与目标清单不符 {path}")
    if os.path.lexists(path):
        verify(path, size, digest)
        if stat.S_IMODE(path.lstat().st_mode) != mode:
            raise ValueError(f"已有文件权限不同 {path}")
        return
    with path.open("xb") as handle:
        handle.write(data)
    path.chmod(mode)


def install(root, cache, offline=False, jobs=3):
    """向干净的 Linux 根目录中还原 opt/py，不覆盖已有不同文件。"""
    root = Path(root).absolute()
    if (sys.platform != "linux" or root.resolve() != root or root == Path("/")
            or root.is_relative_to(HERE.parents[4])):
        raise ValueError("请用 Linux 或 WSL，在仓库外指定无符号链接的临时根目录")
    files = download(cache, offline, jobs)
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    manifest = json.loads((HERE / "files.json").read_bytes())
    for key in ("opt", "opt/py"):
        ensure_dir(root / key, manifest[key][0])
    target = root / "opt/py"
    todo = {}
    for key, row in sorted(manifest.items()):
        if not key.startswith("opt/py/"):
            continue
        name = key.removeprefix("opt/py/")
        if name in EXTERNAL:
            continue
        if any(part in ("", ".", "..") for part in name.split("/")):
            raise ValueError("无效的 KJ 清单路径")
        if len(row) == 1:
            ensure_dir(target / name, row[0])
        elif len(row) == 3:
            todo[name] = row
        else:
            raise ValueError(f"Python 目录不得包含链接 {name}")
    count = len(todo)
    for wheel in files:
        with ZipFile(wheel) as archive:
            for item in archive.infolist():
                name = item.filename
                if name == "gmsh-4.14.1.data/data/lib/libgmsh.so.4.14":
                    name = "libgmsh.so.4.14"
                if name not in todo:
                    continue
                row = todo.pop(name)
                if item.file_size != row[1]:
                    raise ValueError(f"wheel 成员大小不符 {name}")
                put(target / name, archive.read(item), row)
    # 还原原安装器生成的两个标记，保留各包许可和发行所需文件。
    for name, row in todo.items():
        if name.endswith(".dist-info/INSTALLER"):
            data = b"pip\n"
        elif name.endswith(".dist-info/REQUESTED"):
            data = b""
        else:
            raise ValueError(f"发行清单中的文件未还原 {name}")
        put(target / name, data, row)
    print(f"已核对 {count} 个 Python 与 Gmsh 文件。KiCad 绑定和桥接库另行准备。", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--root", type=Path, help="待准备的临时 KJ 根目录")
    mode.add_argument("--download-only", action="store_true", help="只缓存和校验原始 wheel")
    parser.add_argument("--cache", type=Path, required=True, help="仓库外的 wheel 目录")
    parser.add_argument("--offline", action="store_true", help="仅使用已备齐的离线缓存")
    parser.add_argument("--jobs", type=int, default=3, choices=range(1, 5))
    a = parser.parse_args()
    if a.download_only:
        download(a.cache, a.offline, a.jobs)
    else:
        install(a.root, a.cache, a.offline, a.jobs)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, BadZipFile, http.client.HTTPException) as exc:
        sys.exit(f"KJ 组件准备未完成。{exc}")
