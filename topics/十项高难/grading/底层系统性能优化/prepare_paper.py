"""WSL 制卷工具。只构造原版工程、输入及离线真值，不标定，不调用答卷。

在评分目录以 python3 -IB prepare_paper.py paper 刷新，verify-paper 只复核。
array 生成并重放新盘，verify-array 单独复核。qemu 由制卷方单独启动，
会在制作工作盘时启动可信原版验证客体。新盘与存量卷隔离。
"""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import resource
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[1] / "statements" / HERE.name
ROOT = Path("/var/tmp/exo/v6")
# 输入和真值保留制作版本。公开工程的版本用 scoring.RELEASE。
VERSIONS = {"paper_version": "extreme-opt-2-v2", "scoring_version": 6}
TASKS = ("qemu", "array")
TITLE = "底层系统性能优化.md"
# 本卷 93 个发卷路径，按 POSIX 相对路径排序，以 NUL 分隔。这里只锁定文件清单。
# 原件、换行转换后的内容、完整 kit 和起始源码树均另行从实际文件计算摘要。
PUBLIC_PATHS_SHA256 = "37885ec21bca589c001736d1ec5f3f48980ef2809d26b3db2a83f84b19df95a4"


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read(path):
    return json.loads(path.read_bytes())


def save(path, payload):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(json.dumps(payload, ensure_ascii=False, indent=2).encode() + b"\n")
    os.replace(f.name, path)


def public_files():
    """Windows 发卷的母题映射为 task.md，其余路径保留。"""
    files = {"task.md": SOURCE / TITLE, "linux": SOURCE / "linux"}
    require(all(p.is_file() and not p.is_symlink() for p in files.values()),
            "公开卷缺少独立的母题或 Linux 入口")
    require(not (SOURCE / "projects").is_symlink(), "公开工程根目录不能是链接")
    for project in TASKS:
        folder = SOURCE / "projects" / project
        require(folder.is_dir() and not folder.is_symlink(), f"公开工程目录异常 {project}")
        for path in sorted(folder.rglob("*")):
            require(not path.is_symlink(), f"公开包不应含符号链接 {path}")
            if path.is_file():
                rel = path.relative_to(SOURCE).as_posix()
                require("__pycache__" not in path.parts and path.suffix != ".pyc"
                        and path.name != "answer.tar", f"拒绝无关产物 {rel}")
                files[rel] = path
    inventory = b"\0".join(name.encode("utf-8") for name in sorted(files))
    require(hashlib.sha256(inventory).hexdigest() == PUBLIC_PATHS_SHA256,
            "公开材料文件清单与本卷不符，请核对文件名及依赖")
    return files


def executable(path):
    return path.name in {"setup", "build", "check", "meson", "setup-guest"} or path.suffix == ".sh"


def linux_file(rel, path):
    # 对齐 orchestrator/topics/decathlonhard/linux_workspace.py 的 copy_public。
    if rel.startswith("projects/") and (executable(path) or path.suffix in {
            ".py", ".md", ".txt", ".cpp", ".h", ".c", ".ld"}):
        data = path.read_bytes()
        if b"\r\n" in data and b"\0" not in data:
            return data.replace(b"\r\n", b"\n")
    return None


def expand_public(stage):
    """从当前 Windows 原件建新工程。仅展开离线依赖与自测盘，不预热答卷构建。"""
    files = public_files()
    stage.mkdir(mode=0o700)
    # 外层私有目录保持 0700。运行器会把 kit 单独挂给普通账户。
    previous = os.umask(0o022)
    try:
        for rel, path in files.items():
            dst = stage / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            data = linux_file(rel, path)
            if data is None:
                shutil.copyfile(path, dst)
            else:
                dst.write_bytes(data)
            dst.chmod(0o755 if rel == "linux" or executable(path) else 0o644)
        for name in TASKS:
            subprocess.run(["/bin/bash", "./kit/setup", "--no-warm"],
                           cwd=stage / "projects" / name, check=True)
    finally:
        os.umask(previous)


def manifest(paper, update=False):
    from measurement import digest
    files = public_files()
    public, mapped = {}, {}
    changes = []
    for rel, path in files.items():
        raw = public[rel] = sha(path)
        data = linux_file(rel, path)
        mapped[rel] = raw if data is None else hashlib.sha256(data).hexdigest()
        dst = paper / rel
        require(dst.resolve() == dst, f"公开入口路径异常 {rel}")
        if not dst.is_file() or sha(dst) != mapped[rel]:
            require(update, f"发卷与展开结果不符 {rel}")
            # 先完整核对依赖和源文件，再更新不会改变已展开产物的入口。
            refreshable = (rel in {"task.md", "linux", "projects/array/kit/sdk/array_host.py",
                                   "projects/array/kit/public/cases.py"}
                           or rel.endswith(("/task.md", "/public/README.md", "/kit/check"))
                           or (rel.startswith("projects/array/kit/public/") and rel.endswith(".json")))
            require(refreshable, f"需重新展开或重建对应工程 {rel}")
            changes.append((rel, dst, data if data is not None else path.read_bytes()))
    for rel, dst, data in changes:
        require(hashlib.sha256(data).hexdigest() == mapped[rel], f"刷新时公开文件已变化 {rel}")
        with tempfile.NamedTemporaryFile(dir=dst.parent, delete=False) as f:
            f.write(data)
        tmp = Path(f.name)
        tmp.chmod(0o755 if rel == "linux" or executable(dst) else 0o644)
        tmp.replace(dst)
        require(sha(dst) == mapped[rel], f"发卷与展开结果不符 {rel}")
    for name in TASKS:
        project = paper / "projects" / name
        for target in ("kit/check", "kit/setup", "kit/build", "answer/build.sh"):
            require(os.access(project / target, os.X_OK), f"入口不可执行 {name}/{target}")
    from scoring import RELEASE
    return {**RELEASE, "release": {"status": "manifest", "public": public, "linux": mapped},
            "kits": {t: digest(paper / "projects" / t / "kit") for t in TASKS},
            "answers": {t: digest(paper / "projects" / t / "answer") for t in TASKS}}


def verify_paper(root):
    """只读核对在用的公开文件、Linux 映射、完整 kit 与起始工程。"""
    paper = root / "paper"
    receipt = root / "preflight.json"
    require(paper.resolve(strict=True) == paper and not receipt.is_symlink(),
            "公开工程与预检记录须属于本卷")
    expected = read(receipt)
    require(expected == manifest(paper), "公开材料有变化，需在冻结前重新准备")
    return expected


def paper(root):
    from measurement import digest
    from scoring import RELEASE
    target = root / "paper"
    receipt = root / "preflight.json"
    require(not target.is_symlink() and not receipt.is_symlink(), "公开工程与预检记录不能是链接")
    prior = None
    if not target.exists():
        stage = root / ".paper.partial"
        require(not stage.exists() and not stage.is_symlink(), "存在未完成的工程，先检查")
        require(not receipt.exists(), "已有预检记录但缺少工程，请恢复原件或另建发行目录")
        expand_public(stage)
        # setup 会生成本批自测盘和 SDK。所有随卷提供的文件仍须与原件一致。
        info = manifest(stage)
        stage.rename(target)
    else:
        stage = target
        prior = read(receipt)
        require(stage.resolve(strict=True) == stage and prior["paper_version"] == RELEASE["paper_version"]
                and prior["release"]["status"] == "manifest", "只能更新同卷独立工程")
        for name in TASKS:
            for label, folder in [("kits", "kit"), ("answers", "answer")]:
                require(digest(stage / "projects" / name / folder) == prior[label][name],
                        f"本地已展开的 {name}/{folder} 有成分变化，未覆盖")
        info = manifest(stage, update=True)
    if prior != info:
        save(receipt, info)
    print(f"paper ready: {len(info['release']['public'])} files", info["kits"])


def array_summary(path):
    from array_grade import stage_cases
    from array_cases.spec import FORMAT
    from audit_inputs import shape_check
    require(FORMAT == 4, "须先完成格式 4 的制卷程序")
    cases = [m for s in "CRLUM" for m in stage_cases(path, s)]
    main = [m for m in cases if not m["edge"]]
    require(len(main) == 21 and len(cases) == 26
            and all(m["split"] == "formal" and m["scale"] == "full" for m in cases)
            and sum(m["raw_bytes"] for m in main) == 14208 * 2**20
            and all(m["commits"] == 16 and m["reopens"] == 5 for m in main if m["stage"] == "U"),
            "数组实例或版本数不是 正式全量卷")
    totals = {key: sum(m[key] for m in cases)
              for key in ("reopens", "reads", "read_bytes", "commits", "replaced_bytes")}
    require(totals == dict(reopens=91, reads=5319, read_bytes=43017866732,
                           commits=413, replaced_bytes=150406400), "全量工作量不符")
    for m in cases:
        sessions = path / m["id"] / "sessions.json"
        require(sha(sessions) == m["sessions_sha256"], "请求内容与清单不符")
        shape_check(m, read(sessions))
    return {**VERSIONS, "format": FORMAT, "manifest": sha(path / "manifest.json"),
            "cases": len(cases), "primary": len(main),
            "raw_bytes": sum(m["raw_bytes"] for m in cases), **totals}


def verify_array(root):
    from array_cases.__main__ import verify
    target = root / "array-formal"
    result = array_summary(target)
    require(result == read(root / "array-v6.json"), "清单与已验证的运行副本不同")
    verify(target)
    print(result)


def array(root, datasets=None):
    from array_cases.__main__ import build, stage
    from array_cases.prepare import DEFAULT_DATA
    from array_cases.spec import FORMAT
    require(FORMAT == 4, "拒绝生成旧格式数组卷")
    target = root / "array-formal"
    packs = root / "packs"
    pack = packs / "formal-full"
    keys = root / "cases/keys"
    key = keys / "formal-full"
    require(not target.exists() and not target.is_symlink(), "已存在运行副本，只允许 verify-array")
    require(all(p.resolve() == p for p in (pack, key, target)), "拒绝写入其他目录")
    if not pack.exists():
        require(not (packs / ".formal-full.partial").exists(), "已有未完成的原包，请检查原记录")
        keys.mkdir(parents=True, mode=0o700, exist_ok=True)
        if not key.exists():
            with key.open("xb") as f:
                f.write(os.urandom(32))
        build(packs, keys, "formal", "full", DEFAULT_DATA if datasets is None else datasets)
    expected = array_summary(pack)
    require(key.is_file() and key.stat().st_size == 32, "缺少原包密钥")
    # build 和 stage 都会在临时目录逐案重放，全部通过后才各自改名。
    stage(pack, target)
    require(array_summary(target) == expected, "原包与运行清单不一致")
    save(root / "array-v6.json", expected)
    print(expected)


def verify_disks(path, truth):
    require(path.stat().st_mode & 0o077 == 0, "私有目录不应对其他账户开放")
    for case in read(path / "manifest.json")["cases"]:
        image = path / case["disk"]
        require(image.resolve() == image and image.parent == path and image.is_file()
                and image.stat().st_mode & 0o777 == 0o444, "降权运行器须能只读挂载工作盘")
    cmd = [sys.executable, "-B", HERE / "qemu_cases/verify.py", "--raw", truth, path]
    result = json.loads(subprocess.check_output(cmd))
    require(result["suite"] == "official" and result["cases"] == 13 and result["rounds"] == 27,
            "整机工作盘必须为 13 实例 27 轮新版全量卷")
    print(result, flush=True)
    return {**VERSIONS, **result, "manifest": sha(path / "manifest.json")}


def verify_qemu(root):
    info = verify_disks(root / "qemu-official", root / "truth")
    # 兼容单独执行 qemu_cases/generate.py 后按原始真值直接验盘。
    if (root / "qemu-v6.json").exists():
        require(info == read(root / "qemu-v6.json"), "整机清单已经变化")
    return info


def qemu(root, cache=None):
    """仅显式调用此命令才制作工作盘。会运行可信原版作客体验真。"""
    from measurement import digest
    target = root / "qemu-official"
    temp = root / ".qemu-official.partial"
    truth = root / "truth"
    require(all(not p.exists() and not p.is_symlink() for p in (target, temp, truth)),
            "已有工作盘或真值目录，禁止覆盖")
    kit = root / "paper/projects/qemu/kit"
    require(kit.resolve() == kit and digest(kit) == read(root / "preflight.json")["kits"]["qemu"],
            "整机原版工程不符")
    if cache is None:
        cache = Path("/mnt/h/AI_OneShot_Model/build/extreme-opt/private-qwork/packages")
    cmd = [sys.executable, "-Bu", HERE / "qemu_cases/generate.py", "--suite", "official",
           "--cache", cache, "--kit", kit, "--baseline", kit / "baseline",
           "--output", temp, "--raw", truth]
    subprocess.run(cmd, check=True)
    info = verify_disks(temp, truth)
    temp.rename(target)
    save(root / "qemu-v6.json", info)


def resources():
    """所有子进程继承单核、空闲磁盘优先级、低 CPU 优先级和地址空间上限。"""
    os.umask(0o077)
    if os.getpriority(os.PRIO_PROCESS, 0) < 15:
        os.setpriority(os.PRIO_PROCESS, 0, 15)
    subprocess.run(["ionice", "-c", "3", "-p", str(os.getpid())], check=True)
    cpus = os.sched_getaffinity(0)
    os.sched_setaffinity(0, {1 if 1 in cpus else min(cpus)})
    limit = 12 << 30
    soft, hard = resource.getrlimit(resource.RLIMIT_AS)
    limit = min([limit] + [n for n in (soft, hard) if n != resource.RLIM_INFINITY])
    resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
    os.environ["PYTHONDONTWRITEBYTECODE"] = "1"


def main():
    sys.path.insert(0, str(HERE))
    from measurement import ext4
    commands = {"paper": paper, "verify-paper": verify_paper,
                "array": array, "verify-array": verify_array,
                "qemu": qemu, "verify-qemu": verify_qemu}
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=commands)
    args = parser.parse_args()
    resources()
    if not args.action.startswith("verify-"):
        ROOT.mkdir(mode=0o700, exist_ok=True)
    require(ext4(ROOT) == ROOT and ROOT.stat().st_uid == os.geteuid()
            and ROOT.stat().st_mode & 0o777 == 0o700, "必须为独立、私有的 原生目录")
    # 独立的数组生成不占用公开包锁。整机制盘与公开包刷新互斥。
    folder = ROOT if args.action.endswith("array") or not (ROOT / "paper").exists() else ROOT / "paper"
    lock = os.open(folder, os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        commands[args.action](ROOT)
    finally:
        os.close(lock)
    print(args.action, "ok")


if __name__ == "__main__":
    main()
