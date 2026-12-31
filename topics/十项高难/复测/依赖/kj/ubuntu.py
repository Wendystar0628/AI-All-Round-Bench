"""从 Ubuntu 快照与 KiCad 官方 PPA 还原 KJ 的系统文件，不运行 deb 安装脚本。"""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import http.client
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import urllib.request


HERE = Path(__file__).resolve().parent
REPO = HERE.parents[4]
PACKAGES = "505581e8fbdfef7906200e44de2ddc7badbe7da67b19642d80fdbff41e81e138"
GDK = "usr/lib/x86_64-linux-gnu/gdk-pixbuf-2.0"
LOADERS = GDK + "/2.10.0/loaders.cache"
SCHEMAS = "usr/share/glib-2.0/schemas"
MIME = "usr/share/mime"
ENV = {"PATH": "/usr/bin:/bin", "LC_ALL": "C"}


def packages():
    data = (HERE / "ubuntu.json").read_bytes()
    if hashlib.sha256(data).hexdigest() != PACKAGES:
        raise ValueError("KJ 的 Ubuntu 软件包清单已变更，请核对检出内容")
    return json.loads(data)


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify(path, package):
    info = path.lstat()
    if (not stat.S_ISREG(info.st_mode) or info.st_size != package["bytes"]
            or digest(path) != package["sha256"]):
        raise ValueError(f"软件包大小或摘要不符，保留现有文件 {path}")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(cache, package, offline):
    rel = package["path"]
    output = cache / Path(rel).name
    if os.path.lexists(output):
        verify(output, package)
        return output
    if offline:
        raise ValueError(f"离线缓存缺少 {output.name}")
    if "source" in package:
        urls = [package["source"] + rel]
    else:
        urls = ["https://snapshot.ubuntu.com/ubuntu/" + package["snapshot"] + "/" + rel,
                "https://archive.ubuntu.com/ubuntu/" + rel,
                "https://snapshot.ubuntu.com/ubuntu/20261225T120000Z/" + rel]
    errors = []
    opener = urllib.request.build_opener(NoRedirect())
    for url in urls:
        try:
            with tempfile.TemporaryDirectory(dir=cache) as tmp:
                part = Path(tmp) / output.name
                with opener.open(url, timeout=90) as response, part.open("xb") as dest:
                    if response.status != 200:
                        raise ValueError(f"HTTP {response.status}")
                    while block := response.read(1024**2):
                        if dest.tell() + len(block) > package["bytes"]:
                            raise ValueError("下载超出登记大小")
                        dest.write(block)
                verify(part, package)
                os.link(part, output)
                return output
        except (OSError, ValueError, http.client.HTTPException) as exc:
            errors.append(f"{url} {exc}")
    raise ValueError("取件失败，请核对上游或使用本地同版缓存。 " + " | ".join(errors))


def _download(rows, cache, offline, jobs):
    cache = Path(cache).absolute()
    if cache.resolve().is_relative_to(REPO) or cache.is_symlink():
        raise ValueError("请使用仓库外的真实 Ubuntu 缓存目录")
    if not offline:
        cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        paths = []
        for path in pool.map(lambda row: fetch(cache, row, offline), rows):
            paths.append(path)
            if len(paths) % 25 == 0:
                print(f"Ubuntu 下载与校验 {len(paths)}/{len(rows)}", flush=True)
    print(f"Ubuntu 软件包核对通过 {len(paths)}/{len(rows)}", flush=True)
    return paths


def download(cache, offline=False, jobs=3):
    """下载全部原料，不依赖当前机器已装的软件包。"""
    return _download(packages(), cache, offline, jobs)


def prepare_path(root, rel):
    target = root / rel
    if not target.is_relative_to(root) or ".." in Path(rel).parts:
        raise ValueError(f"无效的系统文件名 {rel}")
    if target.parent.resolve() != target.parent:
        raise ValueError(f"目标目录含符号链接 {target.parent}")
    target.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
    return target


def put(root, rel, source, manifest):
    mode, size, expected = manifest[rel]
    if not source.is_file() or source.stat().st_size != size or digest(source) != expected:
        raise ValueError(f"无法复原 {rel}，请核查 Ubuntu 软件包和本机生成工具的版本")
    path = prepare_path(root, rel)
    if os.path.lexists(path):
        info = path.lstat()
        if (not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != mode
                or info.st_size != size or digest(path) != expected):
            raise ValueError(f"已有文件与原件不一致，不覆盖 {path}")
        return
    with source.open("rb") as src, path.open("xb") as out:
        shutil.copyfileobj(src, out)
    path.chmod(mode)
    if digest(path) != expected:
        raise ValueError(f"安装后摘要变化 {rel}")


def unpack(package, targets, root, manifest, staging):
    # 归档成员的文件名、路径和链接不用于写入，只按目标字节数及摘要取普通文件。
    todo = {}
    sizes = set()
    for rel in targets:
        _, size, expected = manifest[rel]
        sizes.add(size)
        todo.setdefault(expected, []).append(rel)
    cmd = ["/usr/bin/dpkg-deb", "--fsys-tarfile", str(package)]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, env=ENV) as proc:
        with proc.stdout:
            with tarfile.open(fileobj=proc.stdout, mode="r|") as archive:
                for member in archive:
                    if not member.isreg() or member.size not in sizes or not todo:
                        continue
                    with archive.extractfile(member) as src:
                        data = src.read()
                    digest_ = hashlib.sha256(data).hexdigest()
                    if digest_ in todo:
                        staging.write_bytes(data)
                        for rel in todo.pop(digest_):
                            put(root, rel, staging, manifest)
            while proc.stdout.read(1024**2):
                pass
        if proc.wait() or todo:
            raise ValueError(f"{package.name} 未能还原登记的文件 {list(todo.values())[:3]}")


def generate(root, missing, manifest, work):
    if LOADERS in missing:
        # 只让已装的系统工具查询宿主自己的 SVG 加载器，不加载下载目录中的二进制。
        query = "/" + GDK + "/gdk-pixbuf-query-loaders"
        plugin = "/" + GDK + "/2.10.0/loaders/libpixbufloader_svg.so"
        (work / "loaders.cache").write_bytes(subprocess.check_output([query, plugin], env=ENV))
        put(root, LOADERS, work / "loaders.cache", manifest)
    if SCHEMAS + "/gschemas.compiled" in missing:
        subprocess.run(["/usr/bin/glib-compile-schemas", "--strict", "--targetdir", work,
                        root / SCHEMAS], env=ENV, check=True)
        put(root, SCHEMAS + "/gschemas.compiled", work / "gschemas.compiled", manifest)
    mime = [k for k in missing if k.startswith(MIME + "/")]
    if mime:
        folder = work / "mime"
        (folder / "packages").mkdir(parents=True)
        for name in ("freedesktop.org.xml", "io.systemd.xml"):
            shutil.copyfile(root / MIME / "packages" / name, folder / "packages" / name)
        subprocess.run(["/usr/bin/update-mime-database", folder], check=True,
                       env={**ENV, "XDG_DATA_DIRS": str(work)})
        for rel in mime:
            put(root, rel, folder / Path(rel).relative_to(MIME), manifest)


def install(root, cache, offline=False, jobs=3, *, use_host=True):
    """在私有临时目录还原系统运行文件。已装的文件只按字节完全匹配时复用。"""
    root = Path(root).absolute()
    if (sys.platform != "linux" or root == Path("/") or root.resolve() != root
            or root.is_relative_to(REPO)):
        raise ValueError("请使用仓库外的 Linux 本地临时根目录")
    root.mkdir(mode=0o700, exist_ok=True, parents=True)
    rows = packages()
    manifest = json.loads((HERE / "files.json").read_bytes())
    direct = {name for row in rows for name in row["files"]}
    generated = {name for name, info in manifest.items()
                 if len(info) == 3 and (name.startswith(MIME + "/") or
                 name in (LOADERS, SCHEMAS + "/gschemas.compiled"))} - direct
    needed = direct | generated
    if use_host:
        for rel in sorted(needed.copy()):
            source = Path("/") / rel
            _, size, expected = manifest[rel]
            if source.is_file() and source.stat().st_size == size and digest(source) == expected:
                put(root, rel, source, manifest)
                needed.remove(rel)
    selected = [row for row in rows if needed.intersection(row["files"])]
    paths = _download(selected, cache, offline, jobs)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        for row, path in zip(selected, paths, strict=True):
            unpack(path, needed.intersection(row["files"]), root, manifest, work / "single")
        generate(root, needed & generated, manifest, work)
    print(f"Ubuntu 与 KiCad 共 {len(direct | generated)} 项还原完成，其中复用本机文件 {len(direct | generated) - len(needed)} 项", flush=True)
