"""由 kit.py 在普通账户的 WSL 中调用。标准输入只含已验证的工程构建材料。"""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile


# 固定路径是原版 ELF 中的编译路径。它们仅存在于临时挂载命名空间。
RELEASE = """
mkdir -p /var/tmp/extopt-qemu-build/{trial/bench,deps}
cd /var/tmp/extopt-qemu-build
for d in /inputs/kit/offline/debs/*.deb; do dpkg-deb -x "$d" deps; done
export PATH="$PWD/deps/usr/bin:/usr/sbin:/usr/bin:/bin"
export sysusr="$PWD/deps/usr" syslib="$PWD/deps/usr/lib/x86_64-linux-gnu"
export LD_LIBRARY_PATH="$syslib" PKG_CONFIG_PATH="$syslib/pkgconfig:$sysusr/share/pkgconfig"
export LIBRARY_PATH="$syslib" CPATH="$sysusr/include"
sed -i "s!^prefix=/usr!prefix=$sysusr!" "$syslib"/pkgconfig/*.pc
cd trial
tar -xJf /inputs/kit/offline/qemu-10.2.1.tar.xz --no-same-owner
cd bench
sed 's/--disable-download/--disable-numa --disable-download/' /inputs/kit/baseline/configure.sh > configure-release.sh
bash configure-release.sh /var/tmp/extopt-qemu-build/trial/qemu-10.2.1
ninja -j4 -d keeprsp qemu-system-riscv64
cp qemu-system-riscv64 /var/tmp/result
"""

FAST = """
mkdir -p /var/tmp/eqbuild.LnfaOivf/seed
cd /var/tmp/eqbuild.LnfaOivf/seed
cp -R /inputs/kit /inputs/answer .
mkdir -p answer/src kit/deps
tar -xJf kit/offline/qemu-10.2.1.tar.xz --strip-components=1 --no-same-owner -C answer/src
unlink answer/src/roms/edk2/EmulatorPkg/Unix/Host/X11IncludeHack
for d in kit/offline/debs/*.deb; do dpkg-deb -x "$d" kit/deps; done
sed -i 's|^prefix=/usr$|prefix=${pcfiledir}/../../..|' kit/deps/usr/lib/x86_64-linux-gnu/pkgconfig/*.pc
python3 -m zipfile -e answer/src/python/wheels/meson-*.whl kit/deps/meson
chmod +x kit/bin/meson
sed -i 's/--disable-download/--disable-numa --disable-download/' answer/build.sh
bash kit/build
cp out/bin/qemu-system-riscv64 /var/tmp/result
"""

ARRAY = """
mkdir /var/tmp/array
cd /var/tmp/array
cp -R /inputs/kit /inputs/answer .
mkdir -p answer kit/baseline/bin
# setup --no-warm 仅对基准程序设置权限，此处使用临时空文件。
touch kit/baseline/bin/array
bash kit/setup --no-warm
cd answer
cmake -S src -B ../build -G Ninja -DCMAKE_BUILD_TYPE=Release -DSDK="$PWD/../kit/sdk"
cmake --build ../build --target array --parallel 2
cp ../build/array /var/tmp/result
cp ../build/blosc2/blosc/libblosc2.a /var/tmp/library
"""


def main():
    mode, = sys.argv[1:]
    if os.getuid() == 0:
        raise ValueError("需要普通 Linux 用户")
    cores = sorted(os.sched_getaffinity(0))
    os.sched_setaffinity(0, (cores[::2] if len(cores) >= 8 else cores)[:2 if mode == "array" else 4])
    os.nice(10)
    script = {"release": RELEASE, "fast": FAST, "array": ARRAY}[mode]
    with tempfile.TemporaryDirectory(prefix="oneshot-kit-", dir="/var/tmp") as tmp:
        inputs = Path(tmp) / "inputs"
        tree = Path(tmp) / "tree"
        inputs.mkdir()
        tree.mkdir()
        with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as archive:
            for entry in archive:
                if not entry.isfile() or Path(entry.name).is_absolute() or ".." in Path(entry.name).parts:
                    raise ValueError("仅接受目录内的普通文件")
                dst = inputs / entry.name
                dst.parent.mkdir(parents=True, exist_ok=True)
                with dst.open("xb") as f:
                    shutil.copyfileobj(archive.extractfile(entry), f)
        cmd = ["/usr/bin/bwrap", "--unshare-all", "--new-session", "--die-with-parent",
               "--clearenv", "--setenv", "PYTHONHASHSEED", "0", "--setenv", "HOME", "/tmp", "--setenv", "LC_ALL", "C",
               "--setenv", "PIP_NO_INDEX", "1", "--setenv", "PIP_DISABLE_PIP_VERSION_CHECK", "1",
               "--setenv", "PATH", "/usr/bin:/usr/sbin:/bin:/sbin", "--ro-bind", "/usr", "/usr",
               "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp",
               "--ro-bind", str(inputs), "/inputs", "--bind", str(tree), "/var/tmp",
               "--chdir", "/var/tmp"]
        for name in ("bin", "sbin", "lib", "lib64"):
            cmd.extend(["--symlink", "usr/" + name, "/" + name])
        for name in ("alternatives", "ld.so.cache", "debian_version", "ssl/certs/ca-certificates.crt"):
            cmd.extend(["--ro-bind", "/etc/" + name, "/etc/" + name])
        cmd.extend(["--", "/bin/bash", "-euc", "umask 022\n" + script])
        subprocess.run(cmd, check=True, stdout=sys.stderr)
        for artifact in (["result", "library"] if mode == "array" else ["result"]):
            data = (tree / artifact).read_bytes()
            print(f"{mode} {artifact} {len(data)} {hashlib.sha256(data).hexdigest()}", file=sys.stderr)
            sys.stdout.buffer.write(data)


if __name__ == "__main__":
    main()
