"""Prepare a private RV64 sysroot using Ubuntu 26.04 release packages."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import file_digest
import json
import lzma
from pathlib import Path
import subprocess as sp
import tarfile

BASE = "https://ports.ubuntu.com/ubuntu-ports"
CORE = "libc6 libc6-dev linux-libc-dev libgcc-s1 libgcc-15-dev libzstd-dev nettle-dev".split()
GCC = """gcc-15-riscv64-linux-gnu cpp-15-riscv64-linux-gnu binutils-riscv64-linux-gnu
binutils-common libbinutils libctf-nobfd0 libctf0 libjansson4 libsframe3 libzstd1
zlib1g libgmp10 libisl23 libmpc3 libmpfr6 libstdc++6 libcc1-0 binutils gcc-15""".split()
PYTHON = """python3.14-minimal libpython3.14-minimal libpython3.14-stdlib
libssl3t64 libexpat1 zlib1g""".split()


def sha256(f):
    with f.open("rb") as fh:
        return file_digest(fh, "sha256").hexdigest()


def index(cache, runtime=None):
    release, packages = (cache / f"riscv64.{suffix}" for suffix in ("Release", "xz"))
    if runtime:
        cache.mkdir(parents=True, exist_ok=True)
        with tarfile.open(runtime) as tar:
            for f in (release, packages):
                entry, = [x for x in tar if x.isfile() and Path(x.name).name == f.name]
                f.write_bytes(tar.extractfile(entry).read())
    sp.run(["gpgv", "--keyring", "/usr/share/keyrings/ubuntu-archive-keyring.gpg", release],
           check=True)
    sha, = [r.split()[0] for r in release.read_text().splitlines()
            if r.endswith(" main/binary-riscv64/Packages.xz") and len(r.split()[0]) == 64]
    if sha != sha256(packages):
        raise ValueError("Bad release index")
    pool = {}
    for stanza in lzma.decompress(packages.read_bytes()).decode().split("\n\n"):
        fields = dict(r.split(": ", 1) for r in stanza.splitlines()
                      if ": " in r and not r.startswith(" "))
        if "Package" in fields:
            pool[fields["Package"]] = fields
    return pool


def resolve(cache, pool, name, fetch=False):
    item = pool[name]
    deb = cache / Path(item["Filename"]).name
    if not deb.is_file() or sha256(deb) != item["SHA256"]:
        if not fetch:
            raise ValueError(f"Missing or corrupt {deb}")
        print(f"Fetching {deb.name}", flush=True)
        sp.run(["curl", "-fsSL", "--retry", "3", "--max-time", "180",
                "-o", deb, f"{BASE}/{item['Filename']}"], check=True)
        if sha256(deb) != item["SHA256"]:
            raise ValueError(deb)
    return deb


def extract(cache, pool, dest, names):
    dest.mkdir(parents=True, exist_ok=True)
    for n in dict.fromkeys(names):
        sp.run(["dpkg-deb", "-x", resolve(cache, pool, n), dest], check=True)
    for n in ("lib", "bin", "sbin"):
        if not (dest / n).exists() and not (dest / n).is_symlink():
            (dest / n).symlink_to("usr/" + n)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("runtime", type=Path, help="signed release index in qemu-runtime/runtime.tar")
    parser.add_argument("--core", action="store_true")
    opt = parser.parse_args()
    pool = index(opt.cache, opt.runtime)
    names = list(dict.fromkeys(CORE if opt.core else CORE + GCC + PYTHON))
    with ThreadPoolExecutor(6) as workers:
        list(workers.map(lambda n: resolve(opt.cache, pool, n, True), names))
    print(json.dumps({n: pool[n]["Version"] for n in names}, indent=2))
