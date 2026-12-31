"""从 Ubuntu Base 与冻结的 .deb 集合还原开发镜像，不安装软件或运行镜像内的程序。"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request


HERE = Path(__file__).resolve().parent
BASE = "ubuntu-base-26.04.1-base-amd64.tar.gz"
CDIMAGE = "https://cdimage.ubuntu.com/ubuntu-base/releases/26.04/release/"
MIRRORS = ("https://snapshot.ubuntu.com/ubuntu/20261216T220000Z/",
           "https://archive.ubuntu.com/ubuntu/")
SIGNER = "843938DF228D22F7B3742BC0D94AA3F0EFE21092"
RELEASE_FILES = {
    "SHA256SUMS": (1244, "c70149f57ea126a96a21d4093b9c3fcff94ed2b9382508b8d888a32295b263f2"),
    "SHA256SUMS.gpg": (833, "5d6daf115ee862e06674278d3207d39b82c23f1e8fa5a141349d80507dce87e0"),
}
PACKAGES = "b2909960802832af43be44fa12a8132810036a30c80538d825b241bd697dbf08"
IMAGE = "145ff84df00ecf4855bba1f2e8a2fe42dd2c2df66cbba630d8b01b1d349598dc"
SIZE = 321860752
LDCACHE = "488ef644377758d7cce931221c1d13a5e4dbb993ffd343433fe7645bd3fbb442"


def digest(path):
    with path.open("rb") as src:
        return hashlib.file_digest(src, "sha256").hexdigest()


def verify(path, size, sha):
    if (path.is_symlink() or not path.is_file() or path.stat().st_size != size
            or digest(path) != sha):
        raise ValueError(f"大小或 SHA-256 错误，保留原文件，请核查 {path.name}")


def sources(keyring, cache, offline):
    if not offline:
        cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    for name, (size, sha) in RELEASE_FILES.items():
        fetch(dict(name=name, path=name, size=size, sha256=sha), cache, offline)
    status = subprocess.run(["gpgv", "--keyring", str(keyring.resolve()), "--status-fd", "1",
                             str(cache / "SHA256SUMS.gpg"), str(cache / "SHA256SUMS")],
                            stdout=subprocess.PIPE, check=True, text=True).stdout
    if not any(line.startswith(f"[GNUPG:] VALIDSIG {SIGNER} ") for line in status.splitlines()):
        raise ValueError("Ubuntu Base 发行清单签名者与参考版不符")
    sums = (cache / "SHA256SUMS").read_text("ascii")
    if not re.search(r"^a496a960472ce474a59590b8987d3a1135d3cbef1991f3b1abe8cacfea8bf85a \*"
                     + re.escape(BASE) + "$", sums, flags=re.M):
        raise ValueError("签名清单中没有同版 Ubuntu Base")
    manifest = HERE / "packages.json"
    if digest(manifest) != PACKAGES:
        raise ValueError("开发包清单与发行版不符")
    rows = json.loads(manifest.read_bytes())
    return [{"name": BASE, "path": BASE, "size": 34931253,
             "sha256": "a496a960472ce474a59590b8987d3a1135d3cbef1991f3b1abe8cacfea8bf85a"}, *rows]


class HttpsOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urllib.parse.urlsplit(newurl).scheme != "https":
            raise ValueError("只允许 HTTPS 重定向")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(row, cache, offline):
    path = cache / row["name"]
    size, sha = row["size"], row["sha256"]
    if path.exists() or path.is_symlink():
        verify(path, size, sha)
        return path
    if offline:
        raise ValueError(f"离线目录缺少 {path.name}")
    mirrors = (CDIMAGE,) if path.name == BASE or path.name in RELEASE_FILES else MIRRORS
    failures = []
    for mirror in mirrors:
        url = mirror + row["path"]
        try:
            with tempfile.TemporaryDirectory(prefix=".download-", dir=cache) as tmp:
                part = Path(tmp) / "part"
                opener = urllib.request.build_opener(HttpsOnly())
                with opener.open(url, timeout=60) as response, part.open("xb") as dst:
                    while chunk := response.read(1024 * 1024):
                        if dst.tell() + len(chunk) > size:
                            raise ValueError("下载内容超出清单大小")
                        dst.write(chunk)
                verify(part, size, sha)
                os.link(part, path)
            return path
        except (OSError, ValueError, http.client.HTTPException) as err:
            failures.append(f"{url} {err}")
    raise ValueError(" | ".join(failures))


def download(rows, cache, jobs, offline):
    if not offline:
        cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    errors = []
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        jobs = [pool.submit(fetch, row, cache, offline) for row in rows]
        for index, job in enumerate(jobs, 1):
            try:
                job.result()
            except (OSError, ValueError) as err:
                print(err, file=sys.stderr, flush=True)
                errors.append(rows[index - 1]["name"])
            if index % 20 == 0 or index == len(jobs):
                print(f"已检查 {index}/{len(jobs)}，其中缺件或异常 {len(errors)}", flush=True)
    if errors:
        raise ValueError(f"{len(errors)} 项未通过。保留已验证缓存，补齐后重试")
    return [cache / row["name"] for row in rows]


def library_cache(tree):
    # 使用宿主的 ldconfig，仅扫描新目录，不更新系统或运行镜像内的代码。
    subprocess.run(["/usr/sbin/ldconfig", "-r", str(tree), "-X", "-i"], check=True)
    path = tree / "etc/ld.so.cache"
    data = path.read_bytes()
    # 2.43 在表尾写入生成工具的补丁版本。固定此生成元数据，逐字节验证完整缓存。
    marker = re.search(rb"ldconfig \(Ubuntu GLIBC 2\.43-2ubuntu2(?:\.[0-9]+)?\) stable release version 2\.43\Z", data)
    if not marker or data[marker.start()-4:marker.start()] != len(marker.group()).to_bytes(4, "little"):
        raise ValueError("无法识别动态库缓存格式，请使用 Ubuntu 26.04 的 glibc 2.43")
    label = b"ldconfig (Ubuntu GLIBC 2.43-2ubuntu2.8) stable release version 2.43"
    frozen = data[:marker.start()-4] + len(label).to_bytes(4, "little") + label
    if hashlib.sha256(frozen).hexdigest() != LDCACHE:
        raise ValueError("动态库缓存与原件不一致")
    path.write_bytes(frozen)


def pack(tree, output):
    # GNU tar 的根目录顺序、软硬链接、固定时间、权限、gzip 参数均影响原件摘要。
    command = ["tar", "--format=gnu", "--numeric-owner", "--owner=0", "--group=0",
               "--mtime=@1767225600", "--mode=u=rwX,go=rX", "--sort=name",
               "--exclude=usr/share/keyrings", "--exclude=usr/share/doc/git/contrib", "-cf", "-",
               "usr", "etc/alternatives", "etc/ld.so.cache", "etc/os-release",
               "etc/debian_version", "etc/mke2fs.conf", "bin", "sbin", "lib", "lib64"]
    with output.open("xb") as dst, subprocess.Popen(command, cwd=tree, stdout=subprocess.PIPE) as tar:
        with tar.stdout:
            subprocess.run(["gzip", "-1n"], stdin=tar.stdout, stdout=dst, check=True)
        if tar.wait():
            raise ValueError("生成 tar 失败")


def build(files, output):
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".ubuntu-compiler-", dir=output.parent) as scratch:
        tree = Path(scratch) / "tree"
        tree.mkdir()
        print("正在展开 Ubuntu Base 和开发包", flush=True)
        subprocess.run(["tar", "--no-same-owner", "-xzf", str(files[0]), "-C", str(tree),
                        "usr", "etc", "bin", "sbin", "lib", "lib64"], check=True)
        for pkg in files[1:]:
            subprocess.run(["dpkg-deb", "--extract", str(pkg), str(tree)], check=True)
        for name, target in (("cc", "gcc"), ("c++", "g++")):
            (tree / "usr/bin" / name).symlink_to(target)
        library_cache(tree)
        candidate = Path(scratch) / "candidate.tar.gz"
        print("正在按发行参数打包", flush=True)
        pack(tree, candidate)
        print(f"候选镜像 {candidate.stat().st_size} 字节，SHA-256 {digest(candidate)}", flush=True)
        verify(candidate, SIZE, IMAGE)
        os.link(candidate, output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, help="仓库外的 Ubuntu Base 与 .deb 缓存")
    parser.add_argument("--out", type=Path, help="仓库外新文件，例如 ~/exo/ubuntu-26.04.1/compiler.tar.gz")
    parser.add_argument("--offline", action="store_true", help="只使用已备齐的原料缓存")
    parser.add_argument("--jobs", type=int, choices=range(1, 5), default=3, help="取件并行数")
    parser.add_argument("--keyring", type=Path, default=Path("/usr/share/keyrings/ubuntu-archive-keyring.gpg"))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--download-only", action="store_true", help="只核对与缓存原料，不构建")
    mode.add_argument("--check", action="store_true", help="只核对 --out 指向的开发镜像，无需缓存")
    args = parser.parse_args()
    if not args.download_only and args.out is None:
        parser.error("请指定 --out")
    if not args.check and args.cache is None:
        parser.error("请指定 --cache")
    if f'IMAGE_SHA256 = "{IMAGE}"' not in (HERE / "linux_workspace.py").read_text("utf-8"):
        raise ValueError("工作区工具与镜像清单版本不同")
    if not args.download_only and (args.check or args.out.exists() or args.out.is_symlink()):
        verify(args.out, SIZE, IMAGE)
        print("已核对开发镜像", args.out, IMAGE)
        return
    if sys.platform != "linux" or os.getuid() == 0:
        raise ValueError("请使用 Linux 或 WSL 的普通账户还原镜像")
    os.umask(0o022)
    os.environ.update(PATH="/usr/bin:/bin", LC_ALL="C")
    for key in ("TAR_OPTIONS", "GZIP", "XZ_OPT", "XZ_DEFAULTS"):
        os.environ.pop(key, None)
    cache = args.cache.resolve()
    inputs = download(sources(args.keyring, cache, args.offline), cache, args.jobs, args.offline)
    if not args.download_only:
        build(inputs, args.out.absolute())
        print("开发镜像与原件一致，已保存", args.out)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        sys.exit(f"还原未完成，未安装候选镜像。{exc}")
