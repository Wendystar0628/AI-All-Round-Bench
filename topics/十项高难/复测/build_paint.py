"""用固定提交的源码重建三支涂色队伍。调用方负责下载、最终 JAR 摘要核对和归位。"""

from __future__ import annotations

from hashlib import sha256
import os
from pathlib import Path
import re
import shutil
import stat
import struct
import subprocess
from typing import NamedTuple
from zipfile import BadZipFile, ZipFile


class Sources(NamedTuple):
    repo: str
    commit: str
    source: str
    package: str
    digest: str
    classes: str


# 类名相对各自的包根目录，包含所有要编译的子包。只从固定列表生成本地路径。
TEAMS = {
    "strong": Sources(
        "2025-Gone-Whalin", "d74560d74618f5cd28e6eeb66a8dfe4b5212f471", "src", "bot1",
        "f1bc0e0b75dbc4bfd5c1756f9c136005c0a3b27ceac29161d5911a4babb89209",
        """Cache Comms CommsTemplate Constants Debug Explorer MapRecorder RobotPlayer Util
        fast/FastIntSet fast/FastIterableLocSet fast/FastLocIntMap fast/FastLocSet fast/FastMath fast/LambdaUtil
        pathing/BFS20 pathing/BugNav pathing/PathFinder pathing/PathingTest
        units/Attacker units/Mopper units/Soldier units/Splasher units/Tower units/Unit"""),
    "podemice": Sources(
        "2025-podemice", "5f58f6e7fa334ceba9034d7847fa30dbc3246ec0", ".", "yorktown",
        "e666fed5819a4860ee8c0afa69ec7590ed0b4e3fe92c0dd628c67b74eaff3f3c",
        """Constants DefenseTower MoneyTower Mopper PaintTower PathFinder Robot RobotPlayer Soldier
        Splasher Tower Unit fast/FastIntSet fast/FastIterableLocSet fast/FastLocIntMap fast/FastMath fast/LambdaUtil"""),
    "OldButGold": Sources(
        "2025-Old-But-Gold", "fa0181b4925d086a7b0a1ff646766a65fc2ed3fc", ".", "basic45",
        "334d139789ddc680568ee6ab4e5c3c887c555c75a4b1e0f2e39dbe9bdef39191",
        """BugNav Constants Explore Map MapTracker MicroManagerMopper MicroManagerSoldier MicroManagerSplasher
        Mopper MopperAttackManager MovementManager MyRobot Pathfinding RobotPlayer RuinManager Soldier
        Splasher SplasherAttackManager SymmetryManager Tower TowerManager Unit Util VisionManager"""),
}
ENGINE_SHA256 = "d0cc775610d5221fc17b23d818bc881bb3e882076a809696d15f8d380b09520b"
MANIFEST = b"Manifest-Version: 1.0\r\nCreated-By: 21.0.13.1 (Eclipse Adoptium)\r\n\r\n"


def _sources(archive: Path, spec: Sources) -> dict[str, bytes]:
    root = f"{spec.repo}-{spec.commit}/"
    if spec.source != ".":
        root += spec.source + "/"
    folder = root + spec.package + "/"
    names = sorted(f"{spec.package}/{name}.java" for name in spec.classes.split())
    digest = sha256()
    sources = {}
    try:
        with ZipFile(archive) as z:
            selected = []
            for item in z.infolist():
                name = item.orig_filename
                if ("\0" in name or "\\" in name or ":" in name or name.startswith("/")
                        or ".." in name.split("/")):
                    raise ValueError("上游 ZIP 含不安全路径")
                if name.casefold().startswith(folder.casefold()) and name.lower().endswith(".java"):
                    if stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFREG):
                        raise ValueError("队伍源码必须是常规文件")
                    selected.append(item)
            if sorted(f.filename for f in selected) != [root + n for n in names]:
                raise ValueError(f"{spec.repo} 的源码列表不匹配，检查提交和压缩包目录")
            if sum(f.file_size for f in selected) > 8 * 1024 * 1024:
                raise ValueError("涂色队伍源码体积异常")
            for name in names:
                data = z.read(root + name)
                # 只绑定路径、长度和原始内容，允许 GitHub 改变顺序、压缩级别和时间戳。
                digest.update(name.encode() + b"\0" + len(data).to_bytes(8, "big") + data)
                sources[name] = data
    except (BadZipFile, RuntimeError) as exc:
        raise ValueError("无法读取涂色队伍源码 ZIP") from exc
    if digest.hexdigest() != spec.digest:
        raise ValueError(f"{spec.repo} 的源码内容摘要不匹配")
    return sources


def _candidates(jdk: Path | None):
    if jdk is not None:
        yield jdk / "bin"
        return
    if home := os.environ.get("JAVA_HOME"):
        yield Path(home) / "bin"
    if compiler := shutil.which("javac.exe" if os.name == "nt" else "javac"):
        yield Path(compiler).resolve().parent
    applications = Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
    for parent in ("Eclipse Adoptium", "Java", "Microsoft", "Amazon Corretto"):
        for folder in sorted((applications / parent).glob("jdk-21*"), reverse=True):
            yield folder / "bin"
    for folder in sorted((Path.home() / ".jdks").glob("*21*"), reverse=True):
        yield folder / "bin"


def _run(tool: Path, work: Path, *args, timeout=180):
    env = {k: v for k, v in os.environ.items() if k.upper() not in {
        "JAVA_TOOL_OPTIONS", "JDK_JAVA_OPTIONS", "JDK_JAVAC_OPTIONS", "_JAVA_OPTIONS", "CLASSPATH"}}
    try:
        result = subprocess.run([tool, *args], cwd=work, env=env, timeout=timeout,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                encoding="utf-8", errors="replace")
    except subprocess.TimeoutExpired as exc:
        raise ValueError(f"{tool.name} 运行超时") from exc
    if result.returncode:
        raise ValueError(f"{tool.name} 退出码 {result.returncode}\n{result.stdout[-1500:]}")
    return result.stdout


def _tools(jdk: Path | None, work: Path):
    suffix = ".exe" if os.name == "nt" else ""
    for directory in dict.fromkeys(_candidates(jdk)):
        javac, jar = (directory.resolve() / (name + suffix) for name in ("javac", "jar"))
        if javac.is_file() and jar.is_file():
            try:
                if all(re.search(rf"(?m)^{tool.stem} 21(?:[.+\s-]|$)", _run(tool, work, "--version", timeout=15))
                       for tool in (javac, jar)):
                    return javac, jar
            except (OSError, ValueError):
                if jdk is not None:
                    raise
    raise ValueError("需要含 javac 和 jar 的 JDK 21，请指定 JDK 根目录或设置 JAVA_HOME")


def _strong_time(path: Path):
    # 原 strong.jar 中两条 META-INF 记录比包目录及 class 文件晚 2 秒。
    # ZIP 的 DOS 时间以两秒为单位，同时写本地头和中央目录，保持压缩数据不变。
    data = bytearray(path.read_bytes())
    with ZipFile(path) as z:
        central = z.start_dir
        for entry in z.infolist():
            local = entry.header_offset
            if data[local:local + 4] != b"PK\x03\x04" or data[central:central + 4] != b"PK\x01\x02":
                raise ValueError("JAR 目录布局异常")
            if entry.filename in ("META-INF/", "META-INF/MANIFEST.MF"):
                for offset in (local + 10, central + 12):
                    struct.pack_into("<H", data, offset, (16 << 11) | (16 << 5) | 23)
            central += 46 + sum(struct.unpack_from("<HHH", data, central + 28))
    path.write_bytes(data)


def build(topic: Path, team: dict, archive: Path, work: Path, jdk: Path | None = None) -> Path:
    """在调用方提供的独立空目录内编译。所有源码校验通过后才调用 JDK。"""
    key = team["id"]
    spec = TEAMS.get(key)
    if spec is None or (team.get("repository"), team.get("commit"), team.get("source"), team.get("package")) != (
            "https://github.com/battlecode-archive/" + spec.repo, spec.commit, spec.source, spec.package):
        raise ValueError(f"涂色队伍未登记或版本不匹配 {key}")
    if work.is_symlink() or work.is_junction() or not work.is_dir() or any(work.iterdir()):
        raise ValueError("请为每支涂色队伍提供独立的空工作目录")
    work = work.resolve()
    sources = _sources(archive, spec)
    engine = (topic / "statements/算法对抗/Battlecode2025/engine/battlecode25-java-3.1.0.jar").resolve()
    if sha256(engine.read_bytes()).hexdigest() != ENGINE_SHA256:
        raise ValueError("Battlecode 引擎版本不匹配")
    javac, jar = _tools(jdk, work)
    classes = work / "classes"
    classes.mkdir()
    for name, data in sources.items():
        path = work / "src" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    _run(javac, work, "-J-XX:ActiveProcessorCount=2", "-proc:none", "--release", "21", "-encoding", "UTF-8",
         "-classpath", engine, "-d", "classes", *["src/" + name for name in sources])

    # 固定发行版的清单和时间戳，避免构建机时区和 JDK 厂商改变 JAR 内容。
    meta = work / "META-INF"
    meta.mkdir()
    (meta / "MANIFEST.MF").write_bytes(MANIFEST)
    when = "2026-12-26T16:16:44Z" if key == "strong" else "2025-02-02T05:37:44Z"
    out = work / (key + ".jar")
    _run(jar, work, "-J-Duser.timezone=UTC", "--create", "--no-manifest", "--date=" + when,
         "--file", out, "META-INF", "-C", classes, spec.package)
    if key == "strong":
        _strong_time(out)
    return out
