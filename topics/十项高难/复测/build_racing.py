"""用 WSL 普通账户离线编译双艇对手。调用方在编译前后分别核对源码和产物摘要。"""

import json
from pathlib import Path
import subprocess


# 与 racing/config.json、双艇竞速/build.py 的参数和顺序一致。
# 不把配置文件中的任意字符串作为编译器参数执行。
FLAGS = (
    "-std=c++17", "-O2", "-static", "-s", "-ftemplate-depth=128",
    "-fconstexpr-depth=128", "-fconstexpr-ops-limit=10000000", "-fmax-errors=20",
    "-fno-diagnostics-show-caret", "-Werror=return-type",
)
BOT_FLAGS = ("-std=gnu++17", "-w", "-Wno-narrowing")

# 只经管道传递文件，既不依赖 Windows 盘符，也不要求 Linux 用户访问宿主目录。
GUEST = r"""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

if not os.getuid() or not os.geteuid():
    sys.exit('Refusing to run compiler as root')
stream = sys.stdin.buffer
size = int(stream.readline())
with tempfile.TemporaryDirectory(prefix='racing-', dir='/tmp') as tmp:
    folder = Path(tmp)
    (folder / 'racing.hpp').write_bytes(stream.read(size))
    (folder / 'player.cpp').write_bytes(stream.read())
    command = ['timeout', '-k', '2', '90', 'prlimit', '--cpu=60', '--as=2147483648',
               'g++', *sys.argv[1:], 'player.cpp', '-lm', '-o', 'program']
    env = dict(PATH='/usr/bin:/bin', LANG='C.UTF-8', TMPDIR=tmp)
    result = subprocess.run(command, cwd=tmp, env=env, stdin=subprocess.DEVNULL,
                            stdout=subprocess.DEVNULL)
    if result.returncode:
        sys.exit('Compiler exit code %s' % result.returncode)
    binary = (folder / 'program').read_bytes()
sys.stdout.buffer.write(binary)
"""


def build(topic: Path, source: Path, work: Path, distro: str = "Ubuntu") -> Path:
    """以 player.cpp 静态编译一份已核对源码，返回 work/program，不执行产物。"""
    if not isinstance(distro, str) or not distro.strip() or distro.startswith("-") or "\0" in distro:
        raise ValueError("请指定 WSL 中已安装的 Ubuntu 发行版名称")
    if not work.is_dir() or any(work.iterdir()):
        raise ValueError("双艇编译需要已创建的空目录")
    kit = topic / "statements/算法对抗/racing"
    config = json.loads((kit / "config.json").read_text(encoding="utf-8-sig"))
    if (not isinstance(config, dict) or config.get("compile_flags") != list(FLAGS)
            or not isinstance(config.get("limits"), dict)
            or config["limits"].get("compile_cpu_sec") != 60
            or config["limits"].get("compile_wall_sec") != 90):
        raise ValueError("双艇编译条件与本版不一致，请核对公开题包和编译工具")
    header = (kit / "racing.hpp").read_bytes()
    payload = str(len(header)).encode("ascii") + b"\n" + header + source.read_bytes()
    command = [
        "wsl.exe", "--distribution", distro, "--user", "nobody", "--cd", "/tmp",
        "--exec", "/usr/bin/python3", "-I", "-B", "-c", GUEST, *FLAGS, *BOT_FLAGS,
    ]
    try:
        result = subprocess.run(command, input=payload, capture_output=True, timeout=150)
    except subprocess.TimeoutExpired as exc:
        raise ValueError("双艇编译或 WSL 启动超时，请核对该发行版及工具链") from exc
    if result.returncode:
        raw = result.stderr or result.stdout
        encoding = "utf-16-le" if b"\0" in raw[:100] else "utf-8"
        detail = raw.decode(encoding, errors="replace").strip()[-1200:]
        raise ValueError(f"双艇编译失败（WSL {distro}，退出码 {result.returncode}）{detail}")
    data = result.stdout
    if not data.startswith(b"\x7fELF\x02\x01") or data[18:20] != b">\0":
        raise ValueError("双艇编译未返回 x86-64 Linux ELF，请检查 WSL 输出与架构")
    target = work / "program"
    with target.open("xb") as file:
        file.write(data)
    return target
