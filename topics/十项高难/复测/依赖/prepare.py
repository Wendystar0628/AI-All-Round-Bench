"""安装公开复测所需的本机依赖。只取件和构建，不执行受测程序或对局。"""
import argparse
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import BadZipFile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import fetch_assets as assets
import retest
from 依赖 import arena, extra, paint, spatial
from 依赖.kj import kit as electronics
from 依赖.linux import kit as systems


# 两个隔离模块由运动会原裁判按相对于仓库根目录的位置加载。
SPORTS = {
    "orchestrator/topics/decathlonhard/grading/software_worker/winbox.py":
        "ab216f70bb7e17bbe13120fd793b7ef29e0de19ffcd2553ef7750d862328212d",
    "factory4/isolation/broker.py":
        "31f37a10d9e3fa0f76288f7c503b28b488118dba2008594739cb57d72407d4db",
}


def java(spec, work, args):
    teams = retest.read(retest.TOPIC / "authoring/算法对抗/涂色大战/sources.json")["teams"]
    team, = [t for t in teams if t["id"] == spec["java_team"]]
    repo = re.fullmatch(r"https://github.com/(battlecode-archive/[\w-]+)", team["repository"])
    if (not repo or not re.fullmatch("[a-f0-9]{40}", team["commit"])
            or not re.fullmatch(r"[\w-]+", team["id"]) or team["sha256"] != spec["sha256"]):
        raise ValueError("来源、提交或目标版本不匹配")
    name = team["id"] + ".zip"
    archive = args.source_dir / name if args.source_dir else None
    if not archive or not archive.is_file():
        if args.offline:
            raise FileNotFoundError(f"缺少离线归档 {name}")
        archive = work / name
        urls = [f"https://codeload.github.com/{repo[1]}/zip/{team['commit']}"]
        if args.mirror:
            urls.insert(0, args.mirror.rstrip("/") + "/" + name)
        assets.download(urls, archive, 32 * 1024 * 1024)
    folder = work / "build"
    folder.mkdir()
    return paint.build(retest.TOPIC, team, archive, folder, args.jdk)


def obtain(spec, by_path, work, args):
    # 保留有权使用的同版预构建原件。只从明确指定的目录按完整相对路径还原。
    if args.source_dir:
        names = [spec["path"]]
        if spec["path"].startswith(systems.ROOT + "/"):
            names.append(spec["path"].removeprefix(systems.ROOT + "/"))
        for name in names:
            original = assets.target(args.source_dir, name)
            if original.is_file():
                return original
    if spec.get("builder") == "nesting":
        from 依赖 import nesting
        return nesting.build(retest.TOPIC, work)
    if "java_team" in spec:
        return java(spec, work, args)
    return assets.produce(retest.TOPIC, spec, by_path, work, args)[0]


def prepare(args):
    manifest = retest.read(retest.EXTERNAL)
    keys = set(args.task or retest.tasks())
    local = getattr(args, "local_baselines", None)
    if local and ("software" not in keys or getattr(args, "try_qemu_build", False)):
        raise ValueError("本机基准仅用于系统优化自建卷，不能与原件试编选项并用")
    specs = [row for key, group in manifest.items() if key in keys for row in group]
    by_path = {s["path"]: s for s in specs}
    if len(by_path) != len(specs):
        raise ValueError("清单路径重复")
    errors = []

    def ensure(root, spec, get_source):
        path = spec["path"]
        try:
            dst = assets.target(root, path)
            if dst.exists():
                assets.verify(dst, spec)
                return
            if args.check:
                raise FileNotFoundError("缺件")
            print("准备", path, flush=True)
            with TemporaryDirectory(prefix="retest-") as temp:
                src = get_source(Path(temp))
                assets.verify(src, spec)
                assets.install(src, dst, spec)
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError, BadZipFile) as exc:
            errors.append(path)
            print(f"未完成 {path}  {exc}", file=sys.stderr)

    if "sports" in keys and not args.answer_only:
        for path, digest in SPORTS.items():
            source = HERE / "运动会" / Path(path).name
            ensure(retest.ROOT, {"path": path, "sha256": digest, "bytes": source.stat().st_size},
                   lambda _, src=source: src)
    # 只准备作答时，按需递归构建 A、B 和所需源码。已有授权成品可直接通过。
    done = set()

    def visit(spec):
        name = spec["path"]
        if name in done:
            return
        done.add(name)

        def build(work):
            prebuilt = args.source_dir and assets.target(args.source_dir, name).is_file()
            if not prebuilt:
                if "copy" in spec:
                    visit(by_path[spec["copy"]])
                if "cpp" in spec and not spec.get("builder"):
                    source, = [s for s in specs if "url" in s and Path(s["path"]).name == spec["cpp"]]
                    visit(source)
            return obtain(spec, by_path, work, args)
        ensure(retest.TOPIC, spec, build)

    problems = []

    def restore(key, module):
        if key not in keys:
            return
        try:
            result = module.restore(retest.TOPIC, args)
            if key == "software" and (local or result):
                if set(result or {}) != set(systems.QEMU_ALIASES):
                    raise ValueError("未返回本机 QEMU 两份构建凭据")
                for name, spec in result.items():
                    dst = assets.target(retest.TOPIC, systems.original(name))
                    if not dst.exists() and not args.check:
                        assets.install(Path(spec["path"]), dst, spec)
                    assets.verify(dst, spec)
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError, BadZipFile) as exc:
            problems.append(key)
            print(f"{key} 随卷依赖未完成。{exc}", file=sys.stderr)

    # 涂色队伍编译依赖官方引擎。公开工程完整性检查则需等 QEMU 源包到位。
    restore("arena", arena)
    restore("transmission", extra)
    restore("hardware", electronics)
    restore("spatial", spatial)
    for spec in sorted(specs, key=assets.priority):
        if not args.answer_only or spec["stage"] == "answer":
            visit(spec)
    restore("software", systems)
    count = len(done) + (len(SPORTS) if "sports" in keys and not args.answer_only else 0)
    if count:
        print(f"补充清单和隔离模块核对通过 {count - len(errors)}/{count} 项。")
    if errors or problems:
        if any("/novapod/" in name for name in errors):
            print("NovaPod 原站曾返回 404。请使用有权访问的 --source-dir 或 --mirror。", file=sys.stderr)
        raise ValueError("已有文件均保留。按《外部文件准备》核对来源和工具链后重试。")
    if "software" in keys and not args.answer_only:
        print("系统优化随卷检查不含评分盘。按 依赖/linux/本机新卷.md 在独立评分机生成并核验评分盘，"
              "沿用原卷全部计分目标，同批仅建一次。")
    print("所选范围的随卷依赖检查完成。专用运行环境仍需按分题说明验收。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--task", choices=list(retest.tasks()), action="append", help="可重复，省略时处理全部")
    parser.add_argument("--check", action="store_true", help="只检查，不联网、不写入或编译")
    parser.add_argument("--answer-only", action="store_true", help="只准备发卷材料及其构建依赖")
    parser.add_argument("--try-qemu-build", action="store_true",
                        help="缺原件时在 WSL 试编译两份模拟器，仅接受与原件摘要一致的产物")
    retest.local_option(parser)
    retest.fetch_options(parser)
    prepare(parser.parse_args())


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, RuntimeError) as error:
        sys.exit(f"未完成。{error}")
