"""按项目发行记录编译定制求解器。使用原构建脚本的源文件校验和补丁。"""
from datetime import datetime, timezone
import importlib.util
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
TOPIC = HERE.parents[2]
SOLVER = TOPIC / "authoring/电子系统综合设计/关节驱动板/solver/build.py"
TOOLS = TOPIC / "statements/电子系统综合设计/kit/tools"
# 两次 configure 产生的编译日期和断言里的源码路径会进入可执行文件。
# 映射仅影响 GCC 的文件路径宏，不需要创建或访问原开发机目录。
PREFIX = "/var/tmp/drive1228/release"
# 对应发行文件 .note.gnu.build-id，独立于源码包摘要与最终 ELF 的完整 SHA-256。
LINKS = {
    "shared": ("libngspice_la-sharedspice.lo", "libngspice.la", "9bb8b279bae0350570b959b12ce028ef0bd48bd9"),
    "batch": ("ngspice-main.o", "ngspice", "82c84d11bce8127602763bbda411be7101fd6533"),
}


def build(source, out, jobs=3):
    if sys.platform != "linux" or os.getuid() == 0:
        raise ValueError("请用普通账户在 Linux 本地文件系统编译")
    source, out = source.resolve(strict=True), out.resolve()
    if any(ch.isspace() for ch in str(out)):
        raise ValueError("请使用无空格的构建路径")
    spec = importlib.util.spec_from_file_location("kj_solver_build", SOLVER)
    solver = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(solver)
    out.mkdir(parents=True)
    root = solver.source_tree(source, out / "source")
    solver.numerical_pivoting(root / "src")
    solver.panels(root / "src")
    solver.devices(root / "src")
    env = dict(os.environ, LC_ALL="C", TZ="UTC")
    for key in ("CC", "CXX", "CFLAGS", "CPPFLAGS", "CXXFLAGS", "LDFLAGS", "MAKEFLAGS", "CONFIG_SITE"):
        env.pop(key, None)
    subprocess.run(["sh", "autogen.sh"], cwd=root, env=env, check=True)
    for folder, when, flags, binary, name in [
        ("shared", "2026-12-27T19:35:26", ["--with-ngshared"], "src/.libs/libngspice.so", "libngspice.so.0"),
        ("batch", "2026-12-27T19:37:27", ["--without-x", "--with-readline=no", "--with-fftw3=no"],
         "src/ngspice", "ngspice"),
    ]:
        env["SOURCE_DATE_EPOCH"] = str(int(datetime.fromisoformat(when).replace(tzinfo=timezone.utc).timestamp()))
        work = out / folder
        work.mkdir()
        subprocess.run([root / "configure", "--enable-klu", "--disable-openmp", "--prefix=/usr",
                        f"CFLAGS=-O3 -ffp-contract=off -ffile-prefix-map={out}={PREFIX}", *flags],
                       cwd=work, env=env, check=True)
        subprocess.run(["make", f"-j{jobs}"], cwd=work, env=env, check=True)
        # 固定编译路径变化引起的链接标识，仅重新链接最终目标，不影响辅助程序。
        obj, target, identifier = LINKS[folder]
        subprocess.run(["make", "-C", "src", "-W", obj, target, f"LDFLAGS=-Wl,--build-id=0x{identifier}"],
                       cwd=work, env=env, check=True)
        subprocess.run(["strip", "-o", out / name, work / binary], cwd=work, env=env, check=True)
    subprocess.run(["g++", "-std=c++17", "-O3", "-ffp-contract=off", "-fPIC", "-shared",
                    "-I", root / "src/include", TOOLS / "bridge.cpp", "-L.", "-l:libngspice.so.0",
                    "-o", "bridge.so"], cwd=out, env=env, check=True)
