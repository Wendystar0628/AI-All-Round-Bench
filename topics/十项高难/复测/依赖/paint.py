"""从引用的上游 ZIP 还原涂色大战两名陪练和七支正式队，仅编译，不运行队伍。"""

from hashlib import sha256
from pathlib import Path
import re
import stat
import struct
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import build_paint as base


# 锁定包内 Java 文件相对路径、长度及原始字节。完整提交号与最终 JAR 摘要见 sources.json。
# 其余三支沿用 build_paint.py 已登记的清单与构建方式。
SOURCE_SHA256 = {
    "normal": "7a813d54dd06886e39a305e2f43d1827257c1fb2733c84b49ff192e75beff1ee",
    "TheKragle": "4e84af90f26804ede3259867c4f28b9d937bc1575cce279ee22911fd5f2ac502",
    "PlaceholderName2": "6e188e2df6e634bbafd8c9161bee0ca05f5d1103da9b83d7698d1c57dd594f24",
    "Caterpillow": "2f128d2e5b29d939ba6c5f1d41e10bd2c5077c6c070be5ba4a13438653ae6f25",
    "confused": "856d6dccd387ab8d6e81e591fa2bad64e7fee914dab8bebae15f3d172caf0655",
    "JustWokeUp": "668d8f4786b3c888f14e5d52c3ed04d2afb257cbe2f5288e525dfa5e44292458",
}


def _sources(archive: Path, team: dict) -> dict[str, bytes]:
    key = team["id"]
    repo = re.fullmatch(r"https://github.com/battlecode-archive/([A-Za-z0-9-]+)", team["repository"])
    if (key not in SOURCE_SHA256 or not repo or not re.fullmatch(r"[0-9a-f]{40}", team["commit"])
            or team["source"] != "java/src" or not re.fullmatch(r"[A-Za-z0-9_]+", team["package"])):
        raise ValueError(f"涂色队伍未登记或版本不匹配 {key}")
    prefix = f"{repo[1]}-{team['commit']}/java/src/"
    packages = [prefix + team["package"] + "/"]
    if key == "normal":
        # V10 含一条对同一提交中旧包的引用。旧包只供 javac 解析，不打入 JAR。
        packages.append(prefix + "V09GoneWhalin/")
    digest = sha256()
    files = {}
    with ZipFile(archive) as z:
        items = [item for item in z.infolist() if item.orig_filename.startswith(tuple(packages))
                 and item.orig_filename.endswith(".java")]
        if len(items) > 256 or sum(item.file_size for item in items) > 8 * 1024 * 1024:
            raise ValueError("涂色队伍源码体积异常")
        for item in sorted(items, key=lambda i: i.orig_filename):
            name = item.orig_filename[len(prefix):]
            if (not re.fullmatch(r"(?:[A-Za-z0-9_]+/)+[A-Za-z0-9_]+\.java", name) or name in files
                    or stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFREG)):
                raise ValueError("队伍源码路径或文件类型异常")
            data = files[name] = z.read(item)
            digest.update(name.encode() + b"\0" + len(data).to_bytes(8, "big") + data)
    if digest.hexdigest() != SOURCE_SHA256[key]:
        raise ValueError(f"{key} 的源码内容摘要不匹配")
    return files


def _normal_time(path: Path):
    """普通陪练的原始 JAR 有三种时间，保持本地头与中央目录一致。"""
    data = bytearray(path.read_bytes())
    early = {"V10/Comms.class", "V10/Globals.class", "V10/Tools/CommType.class"}
    with ZipFile(path) as z:
        central = z.start_dir
        for item in z.infolist():
            if item.filename in early or item.filename.startswith("META-INF/"):
                seconds = 10 if item.filename in early else 20
                for offset in (item.header_offset + 10, central + 12):
                    struct.pack_into("<H", data, offset, (16 << 11) | (56 << 5) | (seconds // 2))
            central += 46 + sum(struct.unpack_from("<HHH", data, central + 28))
    path.write_bytes(data)


def _class_only(path: Path, classes: Path, package: str):
    """Just Woke Up 使用无清单、按目录深度排序的 ZIP。固定 Windows 文件属性。"""
    with ZipFile(path, "x") as z:
        names = [f.relative_to(classes).as_posix() for f in (classes / package).rglob("*.class")]
        for name in sorted(names, key=lambda n: (n.count("/"), n)):
            info = ZipInfo(name, date_time=(2026, 12, 19, 9, 23, 0))
            info.create_system = 0
            info.external_attr = 0x81B60000
            z.writestr(info, (classes / name).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=6)


def build(topic: Path, team: dict, archive: Path, work: Path, jdk: Path | None = None) -> Path:
    """与 build_paint.build 同一接口，调用者安装前还应按外部文件清单核对产物。"""
    key = team["id"]
    if key in base.TEAMS:
        return base.build(topic, team, archive, work, jdk)
    if work.is_symlink() or work.is_junction() or not work.is_dir() or any(work.iterdir()):
        raise ValueError("请为每支涂色队伍提供独立的空工作目录")
    work = work.resolve()
    sources = _sources(archive, team)
    engine = (topic / "statements/算法对抗/Battlecode2025/engine/battlecode25-java-3.1.0.jar").resolve()
    if sha256(engine.read_bytes()).hexdigest() != base.ENGINE_SHA256:
        raise ValueError("Battlecode 引擎版本不匹配")
    javac, jar = base._tools(jdk, work)
    classes = work / "classes"
    classes.mkdir()
    for name, data in sources.items():
        file = work / "src" / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(data)
    package = team["package"]
    inputs = ["src/" + name for name in sources if name.startswith(package + "/")]
    base._run(javac, work, "-J-XX:ActiveProcessorCount=2", "-proc:none", "--release", "21", "-encoding",
              "UTF-8", "-classpath", engine, "-sourcepath", "src", "-d", "classes", *inputs)
    out = work / (key + ".jar")
    if key == "JustWokeUp":
        _class_only(out, classes, package)
    else:
        meta = work / "META-INF"
        meta.mkdir()
        (meta / "MANIFEST.MF").write_bytes(base.MANIFEST)
        when = "2026-12-26T16:56:12Z" if key == "normal" else "2025-02-02T05:37:44Z"
        base._run(jar, work, "-J-Duser.timezone=UTC", "--create", "--no-manifest", "--date=" + when,
                  "--file", out, "META-INF", "-C", classes, package)
        if key == "normal":
            _normal_time(out)
    if sha256(out.read_bytes()).hexdigest() != team["sha256"]:
        raise ValueError(f"{key} 的 JAR 摘要不匹配，请核对 JDK 和打包环境")
    return out
