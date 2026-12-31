"""从 Ubuntu、KiCad PPA、PyPI、Freerouting 重建本机 KJ 离线包。不会安装系统软件。"""
import argparse
import hashlib
import http.client
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tarfile
import tempfile
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler
from zipfile import BadZipFile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import python_packages
import repack
import solver
import ubuntu

INVENTORY = "ee4a37c59da316f058f5594caebb4ad59a4c9c82bf49c919e26d47fa2dee5928"
ARCHIVE = repack.RELEASE[:16] + ".tar.gz"
SOURCE = "ngspice_45.2+ds.orig.tar.gz"
ROUTER = "freerouting-cli-2.6.0-linux-x64.tar.gz"
LICENSE = "freerouting-2.6.0.LICENSE"
RELEASE = "https://github.com/freerouting/freerouting/releases/"
MIRRORS = ("https://snapshot.ubuntu.com/ubuntu/20261216T220000Z/pool/universe/n/ngspice/",
           "https://archive.ubuntu.com/ubuntu/pool/universe/n/ngspice/")
DEBS = {
    "ngspice_45.2+ds-1_amd64.deb":
        (4567644, "08aa3c21ca2390ae68521ccb3545de76663ebfbc643b7bfd87c9320969730fb2"),
    "libngspice0_45.2+ds-1_amd64.deb":
        (2623070, "0421e779da3d67b23f0b90abae663710f8aa7304cf8af4040fa40b96f04100cb"),
}
SPICE_SOURCE = (10630668, "9d01649f943d360e61845d2ab7db7caed4a60fa853e78cc3e2cd24fac546dae0")
SETTINGS = {
    "etc/fonts/fonts.conf": "<fontconfig><dir>/usr/share/fonts</dir><cachedir>/tmp/fontconfig</cachedir></fontconfig>\n",
    "etc/hosts": "127.0.0.1 localhost\n",
    "etc/group": "contest:x:0:\nnogroup:x:65534:\n",
    "etc/nsswitch.conf": "passwd: files\ngroup: files\nhosts: files\n",
    "etc/passwd": "contest:x:0:0:contest:/tmp:/bin/bash\nnobody:x:65534:65534:Guest:/tmp:/bin/bash\n",
    "etc/os-release": 'NAME=Ubuntu\nVERSION_ID="26.04"\n',
    "usr/share/doc/freerouting/origin": RELEASE + "tag/v2.6.0\n",
    "usr/share/kj/spinit": "* KJ1\nset num_threads=1\nunset osdi_enabled\n" + "".join(
        f"codemodel /usr/lib/x86_64-linux-gnu/ngspice/{name}.cm\n"
        for name in ("analog", "digital", "spice2poly", "table", "tlines", "xtradev", "xtraevt")),
}


class HttpsOnly(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urlsplit(newurl).scheme != "https":
            raise ValueError("上游重定向不是 HTTPS 地址")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(cache, name, spec, urls, offline):
    target = cache / name
    if os.path.lexists(target):
        python_packages.verify(target, *spec)
        return
    if offline:
        raise FileNotFoundError(f"离线目录缺少 {target}")
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    errors = []
    for url in urls:
        try:
            with tempfile.TemporaryDirectory(dir=cache) as scratch:
                tmp = Path(scratch) / name
                with build_opener(HttpsOnly()).open(url, timeout=120) as src, tmp.open("xb") as dest:
                    if src.status != 200:
                        raise ValueError(f"HTTP {src.status}")
                    while block := src.read(1024**2):
                        if dest.tell() + len(block) > spec[0]:
                            raise ValueError("上游文件长度超出预期")
                        dest.write(block)
                python_packages.verify(tmp, *spec)
                os.link(tmp, target)
            return
        except (OSError, ValueError, http.client.HTTPException) as exc:
            errors.append(f"{urlsplit(url).hostname}: {exc}")
    raise ValueError(f"{name} 未就绪。{errors}")


def extras(cache, offline=False, need_source=True):
    pins = DEBS | ({SOURCE: SPICE_SOURCE} if need_source else {})
    for name, spec in pins.items():
        fetch(cache, name, spec, [base + name for base in MIRRORS], offline)
    fetch(cache, ROUTER, (23049014, "dafccebde17577c6752e755eaba40504a6b37df03842b57be8b1bc9d17132445"),
          [RELEASE + "download/v2.6.0/" + ROUTER], offline)
    fetch(cache, LICENSE, (35121, "e1c0ad728983d8a57335e52cf1064f1affd1d454173d8cebd3ed8b4a72b48704"),
          ["https://raw.githubusercontent.com/freerouting/freerouting/v2.6.0/LICENSE"], offline)
    print("电路求解器及布线程序原料核对通过", flush=True)


def layout():
    source = HERE / "files.json"
    repack.verify(source, INVENTORY)
    return json.loads(source.read_bytes())


def prepare_dirs(root, files):
    root.mkdir(mode=0o700)
    for path, row in files.items():
        if len(row) == 1 and path != ".":
            target = root / path
            target.mkdir()
            target.chmod(row[0])


def install_extras(root, files, cache, scratch):
    for path, data in SETTINGS.items():
        python_packages.put(root / path, data.encode("ascii"), files[path])
    license_path = "usr/share/doc/freerouting/LICENSE"
    python_packages.put(root / license_path, (cache / LICENSE).read_bytes(), files[license_path])
    with tarfile.open(cache / ROUTER, "r:gz") as tf:
        target = "usr/bin/freerouting-cli"
        member = tf.getmember("freerouting-cli")
        repack.require(member.isreg() and member.size == files[target][1], "Freerouting 归档内容不匹配")
        with tf.extractfile(member) as src:
            python_packages.put(root / target, src.read(), files[target])
    source = scratch / "ngspice-public"
    for name in DEBS:
        subprocess.run(["dpkg-deb", "-x", cache / name, source], check=True)
    for path, row in files.items():
        if len(row) == 3 and path.startswith(("usr/lib/x86_64-linux-gnu/ngspice/",
                                             "usr/share/ngspice/", "usr/share/doc/ngspice/",
                                             "usr/share/doc/libngspice0/")):
            python_packages.put(root / path, (source / path).read_bytes(), row)


def components(root, files, directory):
    for name, (_, expected) in repack.COMPONENTS.items():
        source = directory / Path(name).name
        repack.verify(source, expected)
        python_packages.put(root / name, source.read_bytes(), files[name])


def finish(root, files, output):
    # 所有普通文件均已写入后再创建目录别名，防止跟随软链接落位。
    for name, row in files.items():
        if len(row) == 2:
            (root / name).symlink_to(row[1])
    present = {item.relative_to(root).as_posix() for item in root.rglob("*")} | {"."}
    if present != set(files):
        raise ValueError(f"目录与发行材料不一致。缺少 {sorted(files.keys()-present)[:8]}，多出 {sorted(present-files.keys())[:8]}")
    for name, row in files.items():
        path = root / name
        mode = path.lstat().st_mode
        repack.require(stat.S_IMODE(mode) == row[0], f"{name} 的文件权限不符")
        if len(row) == 3:
            python_packages.verify(path, row[1], row[2])
        elif len(row) == 1:
            repack.require(stat.S_ISDIR(mode), f"{name} 不是目录")
        else:
            repack.require(stat.S_ISLNK(mode) and os.readlink(path) == row[1], f"{name} 链接不符")
    archive = root.parent / ARCHIVE
    repack.pack(root, archive)
    archive.chmod(0o600)
    os.link(archive, output)
    print(f"完整包已核对 {output} SHA-256 {repack.RELEASE}")


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--cache", type=Path, required=True, help="仓库外的本机原料缓存目录")
    args.add_argument("--out-dir", type=Path, help="仓库外的 KJ 输出目录")
    args.add_argument("--components", type=Path, help="已有三份同摘要求解器组件时，指定其目录，跳过编译")
    args.add_argument("--offline", action="store_true", help="不联网，只使用已缓存原料")
    args.add_argument("--download-only", action="store_true", help="只取件和校验，不编译打包")
    args.add_argument("--jobs", type=int, default=3, choices=range(1, 9), help="编译并行数，下载并行不超过四路")
    a = args.parse_args()
    if sys.platform != "linux" or os.geteuid() == 0 or sys.version_info < (3, 12):
        args.error("请用 x86-64 Linux 或 WSL 的普通账户，Python 3.12 或更高版本")
    if not a.download_only and not a.out_dir:
        args.error("需要指定 --out-dir")
    if any(d and d.resolve().is_relative_to(HERE.parents[4]) for d in (a.out_dir, a.cache)):
        args.error("缓存和输出须在仓库外")
    repack.require(json.loads(repack.RUNTIME.read_bytes())["sha256"] == repack.RELEASE, "题包和构建工具不一致")
    files = layout()
    os.umask(0o022)
    if not a.download_only:
        output_dir = a.out_dir.resolve()
        output_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
        output = output_dir / ARCHIVE
        if os.path.lexists(output):
            repack.verify(output, repack.RELEASE)
            print(f"已核验 {output}")
            return
    cache = a.cache.resolve()
    public, wheels, system = cache / "eda", cache / "wheels", cache / "ubuntu"
    jobs = min(4, a.jobs)
    extras(public, a.offline, not a.components)
    if a.download_only:
        python_packages.download(wheels, a.offline, jobs)
        ubuntu.download(system, a.offline, jobs)
        return
    with tempfile.TemporaryDirectory(prefix=".kj-", dir=output_dir) as tmp:
        scratch = Path(tmp)
        root = scratch / "root"
        prepare_dirs(root, files)
        install_extras(root, files, public, scratch)
        python_packages.install(root, wheels, a.offline, jobs)
        ubuntu.install(root, system, a.offline, jobs)
        folder = a.components or scratch / "build"
        if not a.components:
            solver.build(public / SOURCE, folder, a.jobs)
        components(root, files, folder)
        finish(root, files, output)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, RuntimeError, tarfile.TarError, BadZipFile, subprocess.CalledProcessError) as e:
        sys.exit(f"KJ 还原未完成。{e}")
