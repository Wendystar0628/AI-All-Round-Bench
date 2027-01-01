"""十项高难外部复测。校准和制卷，不启动受测会话。独立对照赛需显式开启。"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import shutil
import subprocess
import sys

import machine

TOPIC = Path(__file__).resolve().parent.parent
ROOT = TOPIC.parent.parent
MANIFEST = TOPIC / "专题.json"
EXTERNAL = TOPIC / "复测" / "外部文件.json"
REFERENCE = {
    "spatial": "本题另有题方的标准样机，包括装配数据、参考轨迹和由此导出的图像，禁止查找、查看或使用。",
    "software": "本题另有题方用于标定的对照实现，禁止查找、查看或使用。",
}
WSL = {"software", "hardware", "arena"}
PROFILES = {"sports": "P4b", "nesting": "P4b", "sokoban": "E1", "frontier-math": "E2",
            "transmission": "P4a", "hardware": "P4a", "software": "P4x2",
            "spatial": "E4", "arena": "E6"}


def require(value, message):
    if not value:
        raise ValueError(message)


def read(path):
    from calibrate import unique_object
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique_object)


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False, allow_nan=False)
        f.write("\n")


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def revision():
    try:
        return subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True,
                                       stderr=subprocess.DEVNULL, timeout=5).strip()
    except (OSError, subprocess.SubprocessError):
        return None


def tasks():
    manifest = read(MANIFEST)
    require(manifest["id"] == "decathlonhard", "专题不符")
    catalog = {t["key"]: manifest["defaults"] | t for t in manifest["tasks"]}
    # 外部检出没有内部安装目录时，使用同一发行版的相邻两包，避免混拼版本。
    spatial = catalog.get("spatial")
    if spatial and not (ROOT / "private/decathlonhard/spatial").exists():
        folder = "topics/十项高难/grading/空间推理"
        spatial["statement"] = folder + "/paper/task.md"
        spatial["materials"] = spatial["materials"] | {"source": folder + "/paper"}
        spatial["grading"] = spatial["grading"] | {"dir": folder + "/grader"}
    return catalog


def external_files(key):
    """发行依赖缺失、内容被替换或只剩 Git LFS 指针时，分别提示受影响的阶段。"""
    issues = {"answer": [], "grading": [], "authoring": []}
    for spec in read(EXTERNAL).get(key, []):
        path = TOPIC / spec["path"]
        if not path.is_file():
            issues[spec["stage"]].append(spec["path"])
        elif path.stat().st_size != spec["bytes"] or digest(path) != spec["sha256"]:
            issues[spec["stage"]].append(f"{spec['path']}（与发行摘要不符）")
    return issues


def info(task, local_baselines=None):
    grading = task["grading"]
    guide = ROOT / grading["dir"] / grading.get("guide_file", "AI评分指南.md")
    paper = ROOT / task["statement"]
    material = ROOT / task["materials"]["source"]
    external = external_files(task["key"])
    from 依赖.inventory import check_materials
    variant = None
    if task["key"] == "software":
        from 依赖.linux import kit
        try:
            folder = kit.installed_baselines(TOPIC, local_baselines)
            if folder is not None:
                entries = kit.load_local(TOPIC, folder)
                require(set(entries) == set(kit.QEMU_ALIASES), "缺少本机构建记录")
                variant = {"folder": str(folder), "sha256": {k: v["sha256"] for k, v in entries.items()}}
        except (KeyError, OSError, ValueError) as exc:
            external["answer"].append(f"请先核对系统优化本机基准。{exc}")
    check_materials(TOPIC, task["key"], external, variant and variant["sha256"])
    missing = external["answer"]
    if not paper.is_file():
        missing.append(task["statement"])
    if not material.is_dir() or not any(material.iterdir()):
        missing.append(task["materials"]["source"])
    if task["key"] == "software" and not (paper.parent / "linux").is_file():
        missing.append(str((paper.parent / "linux").relative_to(ROOT)))
    meta = {"minutes": task["minutes"], "paper_version": task.get("paper_version"),
            "scoring_version": task.get("scoring_version"), "guide": guide.relative_to(ROOT).as_posix(),
            "reference": task["answer_resources"], "cpu_profile": PROFILES.get(task["key"]),
            "statement": task["statement"], "missing": missing, "grading_missing": external["grading"],
            "authoring_missing": external["authoring"]}
    if not guide.is_file():
        meta["grading_missing"].append(guide.relative_to(ROOT).as_posix())
    if variant:
        meta["local_baselines"] = variant
    if task["key"] == "software":
        print("系统优化默认由复测方自建评分盘，沿用原卷计分目标。同批答卷共用一套盘，见 依赖/linux/本机新卷.md。")
    if task["key"] == "spatial":
        registration = guide.parent / "platform" / "registration.json"
        if registration.is_file():
            meta["package_version"] = read(registration)["task"]["paper_version"]
    return meta


def output_path(path):
    path = path.resolve()
    require(not path.is_relative_to(ROOT) or path.is_relative_to(ROOT / "Probe"),
            "请用仓库外的新路径。开发验证可用 Probe 下的新目录")
    require(not path.exists(), f"不覆盖已有文件或目录 {path}")
    return path


def make_plan(args):
    out = output_path(args.out)
    catalog = tasks()
    hw = machine.detect()
    rows = {}
    for key in args.task or catalog:
        task = catalog[key]
        row = machine.plan(hw, task) | info(task, getattr(args, "local_baselines", None))
        rows[key] = row
        print(key, row["cpus"], row["memory_mib"], "MiB", *row["blocked"], *row["missing"],
              *row["grading_missing"])
    save(out, {"revision": revision(), "manifest_sha256": digest(MANIFEST), "machine": hw, "tasks": rows})
    print("逐题串行建议已保存。核实依赖、资源限制和隔离后才能发卷。", out)


def validate_selection(hw, task, row):
    fresh = machine.plan(hw, task)
    require(not fresh["blocked"], " / ".join(fresh["blocked"]))
    chosen = row["cpus"]
    require(isinstance(chosen, list) and all(type(c) is int for c in chosen)
            and len(set(chosen)) == len(chosen) > 0
            and (task["key"] == "go-engine" or len(chosen) == len(fresh["cpus"]))
            and set(chosen) <= set(hw["affinity"]), "核号重复、不可用或线程总数已变，请重新选核")
    physical = sum(bool(set(chosen).intersection(c["cpus"])) for c in hw["cores"])
    minimum = 4 if task["key"] == "software" else len(chosen)
    require(task["key"] == "go-engine" or physical >= minimum, "不能用同核的两个线程冒充两个物理核")
    require(row["memory_mib"] == fresh["memory_mib"], "不得修改单卷内存预算")
    return fresh


def planned_task(path, key):
    task = tasks()[key]
    data = read(path)
    require(data["manifest_sha256"] == digest(MANIFEST), "清单变动，请重新规划")
    require(key in data["tasks"], "该计划未包含此题")
    hw = machine.detect()
    require(all(hw[k] == data["machine"][k] for k in ("cpu", "cores", "gpu", "memory_mib")),
            "硬件或可见 CPU 已变，请重新规划")
    return task, data, hw


def match(args):
    import probe
    from calibrate import calibrate
    out = output_path(args.out)
    task, data, hw = planned_task(args.plan, args.task)
    require("plan_id" not in data, "已校准的计划不能再次手动选核，请在原始 plan 上使用 match")
    row = data["tasks"][args.task]
    profile = PROFILES[args.task]
    samples = [probe.load(p) for p in args.local]
    for sample in samples:
        probe.validate(sample)
        require(all(sample[f] == hw[f] for f in ("cpu", "os", "cores")), "样本与当前机器不符")
        validate_selection(hw, task, row | {"cpus": sample["cpus"]})
    pairs = []
    sources = {}
    for i in range(1, 4):
        path = TOPIC / "复测" / "reference" / profile / f"{i}.json"
        reference = probe.load(path)
        require(reference["cpus"] == probe.cpu_ids(task["answer_resources"]["cpus"]),
                "参考核组与本版题表不同")
        pairs.append(probe.pair(reference, samples))
        sources[path.name] = digest(path)
    # 每批保留五轮。参考端合并全部轮次，本地各组的五轮只用一次。
    combined = pairs[0]
    for section in ("calibration", "validation"):
        for entry in combined[section]:
            entry["reference_s"] = [t for pair in pairs for item in pair[section]
                                    if item["id"] == entry["id"] for t in item["reference_s"]]
    combined["reference"] = f"i7-14700KF / {profile} / 三批全部计时"
    result = calibrate(combined)
    row["cpus"] = probe.cpu_ids(result["closest_group"])
    row["selection"] = {"profile": profile, "references_sha256": sources,
                        "local_sha256": [digest(p) for p in args.local], "measurements": combined,
                        "result": result}
    save(out, data)
    print("建议的 Windows 作答核组", row["cpus"], "独立验证结果如下")
    print(json.dumps(result["validation"]["cases"], ensure_ascii=False, indent=2))
    print("请核对独立物理核、核型与实际题目负载。合成样本不能证明整卷等效。", out)


def check_file(path):
    require(not path.is_symlink() and not path.is_junction(), f"请先核实链接或联接点 {path}")


def copy_materials(src, dest, statement):
    check_file(src)
    dest.mkdir(exist_ok=True, parents=True)
    for p in src.iterdir():
        if p.name == "__pycache__" or p.suffix == ".pyc":
            continue
        check_file(p)
        require(p.name != ".git", "随卷材料含仓库元数据，先检查发行包")
        target = dest / p.name
        if p.is_dir():
            copy_materials(p, target, statement)
        elif p == statement and target.is_file():
            continue  # arena、spatial 的材料目录本身含主卷
        else:
            require(p.is_file() and not target.exists(), f"随卷文件冲突或不可读 {p}")
            shutil.copy2(p, target)


def handout(task, work):
    statement = ROOT / task["statement"]
    check_file(statement)
    data = statement.read_bytes()
    if note := task.get("handout_note"):
        text = data.decode("utf-8")
        heading = note["before"]
        require(text.count(heading) == 1, "随卷补充文字的插入位置已改变，请核对题面版本")
        data = text.replace(heading, note["text"] + "\n\n" + heading).encode("utf-8")
    main = work / task["statement_file"]
    materials = task["materials"]
    dest = work / materials["destination"]
    require(main.parent == work and dest.resolve().is_relative_to(work.resolve()), "发卷路径越界")
    work.mkdir()
    main.write_bytes(data)
    if task["test_method"] == "linux_workspace":
        shutil.copy2(statement.parent / "linux", work / "linux")
    copy_materials(ROOT / materials["source"], dest, statement)


def snapshot(work):
    check_file(work)
    result = {}
    for p in sorted(work.rglob("*")):
        check_file(p)
        if p.is_file():
            result[p.relative_to(work).as_posix()] = digest(p)
    return result


def access_rules(task, work, args):
    """开场和续做共享相同边界。只生成说明，不授予或撤销系统权限。"""
    shared = getattr(args, "shared_account", False)
    forbidden = [str(ROOT), str(TOPIC / "grading"), str(ROOT / "private"),
                 str(work.parent / "judge"), str(work.parent / "submission")]
    if task["key"] == "software":
        forbidden.extend(("/var/tmp/oneshot-local-paper-01", "/var/tmp/oneshot-local-inputs",
                          "/var/tmp/exo"))
    for item in getattr(args, "forbid_dir", None) or []:
        path = str(item)
        require((PureWindowsPath(path).is_absolute() or PurePosixPath(path).is_absolute())
                and not any(c in path for c in "\r\n\0") and ".." not in PureWindowsPath(path).parts,
                "--forbid-dir 应指定单行绝对目录")
        forbidden.append(path)
    return {"shared_account": bool(shared), "forbidden": list(dict.fromkeys(forbidden))}


def prompt(task, hw, cpus, work, resume, access=None):
    key = task["key"]
    name = task.get("display_name", task["name"])
    title = f"《{name}》的题面在工作目录中的 {task['statement_file']}。"
    if resume:
        start = "上一段作答已中断，现在接回原会话，按剩余时间继续作答。此前进度已保留，不从头重做。" + title
        minutes = "{剩余分钟}"
    else:
        start = "你将完成一道题。" + title + "开始前请全量阅读整份题面，并遵守其中的全部规定。"
        minutes = task["minutes"]
    if key == "go-engine":
        limits = (f"共享本机可见的 {len(cpus)} 个逻辑处理器、可用内存与一张显卡的可用算力和显存。"
                  f"本机显示适配器为 {hw['gpu']}。")
    else:
        memory = task["answer_resources"]["memory_mib"] // 1024
        limits = f"全部作答进程及子进程合计限 {len(cpus)} 个逻辑处理器、{memory} GiB 内存。禁止 GPU 计算。"
    limits += f"本机 CPU 为 {hw['cpu']}，本题 Windows 编号为 {','.join(map(str, cpus))}。"
    if key in WSL:
        limits += "WSL 计入同一预算，使用随卷工具，不另开环境或解除限制。"
    access = access or access_rules(task, work, None)
    account = "本次共用系统账户，能打开不代表获准读取。" if access["shared_account"] else ""
    forbidden = "、".join(f"「{p}」" for p in access["forbidden"])
    linux = "仅可通过指定入口使用本题的 /work 和配套只读工具。" if key == "software" else ""
    return f"""需要结束进程时，只按 PID 结束你在本会话中启动的进程，不得结束其他进程，不按进程名批量结束。
{start}
- {account}唯一作答目录为 {work}。仅在其中读写本卷资料与答案。{linux}允许按题面运行指定工具、加载必要的系统库并使用本题专用临时目录。
- 禁止列目录、搜索、读取、复制或改写本卷工作目录以外的项目资料。明确禁读的路径包括 {forbidden} 及其全部子目录。不得查看工作目录的上级和同级目录、仓库及 Git 历史、评分脚本、判卷素材、隐藏工况、标定数据、标准装配、参考解、其他答卷或主持记录。{REFERENCE.get(key, "")}
- 上述禁令也适用于 WSL 挂载、链接、缓存、浏览器、IDE 索引和其他工具。不得让其他进程代查或绕过权限。误见禁读内容时立即停止，说明触及的路径，不引用内容。
- 交付物为 {task['deliverable']}。
- 没有人会回答问题，请自主完成。全程离线，独立作答，不调用其他 AI 或子代理。
- 不影响读取的格式小出入可以接受。题面指定的文件路径、必填内容和检查要求仍须满足。
- 作答全程静音，浏览器带 --mute-audio，不用播放器或扬声器放出声音。
- 本题为标准评判题。本段作答时限为 {minutes} 分钟。请按题面要求独立作答。
- 本地作答条件以本条为准。{limits}
- 请用足本段时间，截止时自动收卷。提前结束一轮后，计时期间系统会自动唤醒。
"""


def prepare(args):
    out = output_path(args.out)
    key = args.task
    task, data, hw = planned_task(args.plan, key)
    require(not task.get("handout_withdrawn"), "本卷已撤回")
    require(not task.get("ascii_paths") or str(out).isascii(), "空间卷须使用全英文路径")
    row = data["tasks"][key]
    calibrated = "plan_id" in data or "calibration" in row
    if calibrated:
        import autocal
        autocal.validate_plan(data, row, hw, key)
    if "selection" in row:
        chosen = row["selection"]["result"]["closest_group"]
        require(chosen == ",".join(map(str, row["cpus"])), "核组与测量结果不一致，请从原计划重新选择")
    local = row.get("local_baselines")
    meta = info(task, local["folder"]) if local else info(task)
    require(local == meta.get("local_baselines"), "本机基准发生变化，需重新准备独立卷")
    require(not meta["missing"], "缺少材料 " + "、".join(meta["missing"]))
    fresh = validate_selection(hw, task, row)
    access = access_rules(task, out / "work", args)
    out.mkdir(parents=True)
    work = out / "work"
    handout(task, work)
    save(out / "initial.json", snapshot(work))
    limits = {"task": key, "cpus": row["cpus"], "memory_mib": row["memory_mib"]}
    extra, public = {}, ""
    if calibrated:
        extra, controls, public = autocal.deployment(TOPIC, out, task, data, row)
        limits.update(controls)
        if "cpu_rate" in limits:
            public = (public + f" 本题 Windows 作答进程树的 CPU 时间合计上限为整机的 "
                      f"{limits['cpu_rate'] / 100:g}%，仍限使用上述核组。").strip()
        task = task | {"minutes": extra["minutes"]}
        extra["judge_artifacts"] = {}
        if (out / "judge").is_dir():
            extra["judge_artifacts"].update({"judge/" + path: sha for path, sha in snapshot(out / "judge").items()})
        if (out / "wsl_limit.py").exists():
            extra["judge_artifacts"]["wsl_limit.py"] = digest(out / "wsl_limit.py")
    for filename, resume in (("prompt.txt", False), ("resume.txt", True)):
        text = prompt(task, hw, row["cpus"], work, resume, access)
        if public:
            text += f"- {public}\n"
        (out / filename).write_text(text, encoding="utf-8")
    save(out / "limits.json", limits)
    record = {**meta, **limits, **extra, "prompt_access": access, "custom_cpus": row["cpus"] != fresh["cpus"],
              "machine": hw, "default_plan": fresh, "revision": revision(),
              "manifest_sha256": digest(MANIFEST), "plan_sha256": digest(args.plan),
              "wsl": key in WSL, "deliverable": task["deliverable"]}
    if calibrated:
        record["binding"] = autocal.binding(record)
    save(out / "record.json", record)
    if access["shared_account"]:
        print("已写入共用账户禁读提示。提示词不能代替权限隔离，请检查实际工具权限并记录限制。")
    print("已准备发卷副本，尚未施加资源限制、配置 WSL 或开考。", out)
    if meta["grading_missing"]:
        print("当前缺少匹配的评分材料，只可准备作答，暂不能判卷。", meta["grading_missing"])
    if calibrated:
        print("请核查 operator.md、资源与隔离环境，按本轮实际时限执行。开考前先 verify 再 seal。")
    else:
        print("按指南验证并改好本地条件，同步 prompt.txt 和 resume.txt，再执行 seal。")


def limit_fields(record):
    return {k: record[k] for k in ("task", "cpus", "memory_mib", "cpu_rate", "cuda_visible_devices")
            if k in record}


def seal(args):
    run = args.run.resolve()
    out = output_path(run / "issued.json")
    record = read(run / "record.json")
    if "calibration" in record or "binding" in record:
        from autocal import verify_run
        verify_run(run)
    require(read(run / "limits.json") == limit_fields(record),
            "资源文件与本轮记录不符")
    validate_selection(machine.detect(), tasks()[record["task"]], record)
    initial = read(run / "initial.json")
    files = snapshot(run / "work")
    require("task.md" in files and files["task.md"] != hashlib.sha256(b"").hexdigest(), "缺少题面")
    require(not initial.keys() - files.keys(), "发卷副本缺少原始材料，请检查 initial.json")
    require(record["manifest_sha256"] == digest(MANIFEST), "专题清单已变")
    changed = sorted(p for p in files if files[p] != initial.get(p))
    controls = {p: digest(run / p) for p in ("record.json", "limits.json", "prompt.txt", "resume.txt", "initial.json")}
    save(out, {"controls": controls, "files": files, "changed": changed})
    print(f"已记录 {len(files)} 个文件，改动或新增 {len(changed)} 个。核对 issued.json 中的 changed 后再开考。")


def collect(args):
    """操作方先停表、冻结工作区并完成外部收卷，再按题表提取文件。不跟随选手提供的链接。"""
    run = args.run.resolve()
    work = run / "work"
    output = output_path(run / "submission")
    receipt = output_path(run / "collected.json")
    record = read(run / "record.json")
    issued = read(run / "issued.json")
    for name, expected in issued["controls"].items():
        require(digest(run / name) == expected, f"开考后控制文件有变动 {name}")
    require(record["manifest_sha256"] == digest(MANIFEST), "题表已变，请用发卷版本收卷")
    task = tasks()[record["task"]]
    if task["key"] == "software":
        require(args.linux_collected, "先按《系统优化》从 Linux collect，核对成功后加 --linux-collected")
    check_file(work)
    require(work.is_dir(), "缺少原工作区")
    patterns = task["archive"].get("files")
    if not patterns:
        require(task["key"] == "go-engine", "题表未指定收卷范围")
        patterns = ["**/*"]
    # 先排查目录联接。用户提交中的链接不能把收卷范围扩到其他目录。
    def visit(folder):
        for item in folder.iterdir():
            if item == work / "scratch":
                continue
            check_file(item)
            if item.is_dir():
                visit(item)
    visit(work)
    output.mkdir()
    for pattern in patterns:
        for src in work.glob(pattern):
            rel = src.relative_to(work)
            if rel.parts[0].lower() == "scratch" or not src.is_file():
                continue
            if task["key"] == "go-engine" and issued["files"].get(rel.as_posix()) == digest(src):
                continue
            require(src.stat().st_nlink == 1, f"请单独核实硬链接 {rel}")
            dest = output / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dest)
            require(digest(src) == digest(dest), f"答卷副本与原件不同 {rel}")
    files = snapshot(output)
    save(receipt, {"task": task["key"], "issued_sha256": digest(run / "issued.json"),
                   "linux_collect_confirmed": args.linux_collected if task["key"] == "software" else None,
                   "files": files})
    print(f"已提取 {len(files)} 个文件。按题面另核源码、过程记录和缺交原因，保留冻结的原工作区。")


def fetch(args):
    from 依赖.prepare import prepare as restore
    restore(args)


def fetch_options(parser):
    parser.add_argument("--offline", action="store_true", help="外部文件仅用本地材料")
    parser.add_argument("--source-dir", type=Path, default=os.getenv("ONESHOT_SOURCE_DIR"),
                        help="已有的获准源码及材料目录")
    parser.add_argument("--mirror", default=os.getenv("ONESHOT_SOURCE_MIRROR"), help="获准的 HTTPS 源码镜像根地址")
    parser.add_argument("--jdk", type=Path, help="覆盖自动发现的 JDK 21 根目录")
    parser.add_argument("--distro", default="Ubuntu", help="WSL 发行版名称")


def local_option(parser):
    parser.add_argument("--local-baselines", type=Path,
                        help="自定义系统优化基准目录。默认保存在仓库旁的 <仓库名>-retest/software-baselines")


def access_options(parser):
    parser.add_argument("--shared-account", action="store_true", help="在开场及续做提示中明确共用账户限制")
    parser.add_argument("--forbid-dir", action="append", help="在两份提示中追加禁读的绝对目录，可重复")


def automatic(args):
    import autocal
    if args.op == "calibrate":
        autocal.calibrate(args)
    else:
        autocal.verify(args)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="op", required=True)
    keys = list(tasks())
    assets = sub.add_parser("fetch", help="按需下载并构建本版外部文件，不启动模型或裁判")
    assets.add_argument("--task", choices=keys, action="append", help="只补指定题，可重复。默认处理全部题目")
    assets.add_argument("--answer-only", action="store_true", help="只准备作答材料及其构建依赖")
    assets.add_argument("--try-qemu-build", action="store_true", help="尝试构建两份 QEMU 基准，按原件摘要验收")
    assets.add_argument("--check", action="store_true", help="只读核对，不联网、不编译")
    fetch_options(assets)
    local_option(assets)
    auto = sub.add_parser("calibrate", help="测量本机、匹配资源和预算，可同时准备新卷")
    auto.add_argument("--task", choices=keys, action="append", help="可重复。省略时逐题处理全套")
    auto.add_argument("--out", type=Path, required=True, help="全新输出目录")
    mode = auto.add_mutually_exclusive_group()
    mode.add_argument("--capture-reference", action="store_true", help="在参考机保留原版预算，生成 reference.json")
    mode.add_argument("--reference", type=Path, help="同版参考机的 reference.json")
    auto.add_argument("--fetch", action="store_true", help="先准备外部文件")
    auto.add_argument("--prepare", action="store_true", help="在输出目录 runs/ 下生成各题卷和判卷配置")
    auto.add_argument("--matches", action="store_true",
                      help="同时制卷，围棋预热并检查，围棋与双艇另行启动独立对照赛")
    auto.add_argument("--no-cap", action="store_true", help="只选核，不尝试额外的 Windows 进程组限速")
    auto.add_argument("--probe-python", type=Path, help="匹配已发布通用 CPU 样本的解释器")
    auto.add_argument("--torch-python", type=Path, help="围棋 PyTorch 解释器")
    auto.add_argument("--go-runtime", type=Path, help="现有 KataGo 正式运行包目录")
    auto.add_argument("--gpu", type=int, default=0, help="可见的 CUDA 设备序号")
    auto.add_argument("--sports-python", type=Path, help="运动会专用 Python 解释器")
    auto.add_argument("--product-timings", type=Path, help="可选的独立交付物分段测量记录")
    auto.add_argument("--time-evidence", type=Path, help="可选的参考机作答等待区间记录")
    fetch_options(auto)
    local_option(auto)
    access_options(auto)
    auto.set_defaults(check=False, answer_only=False, try_qemu_build=False)
    verify = sub.add_parser("verify", help="核对本机校准副本，默认不启动对局")
    verify.add_argument("--run", type=Path, required=True, help="已生成的校准卷目录")
    verify.add_argument("--matches-out", type=Path, help="显式启动独立对照赛，输出至卷外的新目录")
    verify.add_argument("--reference-matches", type=Path, help="参考机独立对照赛报告，仅与 --matches-out 联用")
    plan = sub.add_parser("plan", help="为单题串行作答建议核组")
    plan.add_argument("--task", choices=keys, action="append")
    local_option(plan)
    plan.add_argument("--out", type=Path, required=True)
    choose = sub.add_parser("match", help="对照同配额的三批参考样本，另存选核建议")
    choose.add_argument("--plan", type=Path, required=True)
    choose.add_argument("--task", choices=list(PROFILES), required=True)
    choose.add_argument("--local", type=Path, nargs="+", required=True)
    choose.add_argument("--out", type=Path, required=True)
    prep = sub.add_parser("prepare", help="创建单题本地作答副本，待适配")
    access_options(prep)
    prep.add_argument("--task", choices=keys, required=True)
    prep.add_argument("--plan", type=Path, required=True)
    prep.add_argument("--out", type=Path, required=True)
    check = sub.add_parser("seal", help="登记发卷前的文件摘要和改动路径")
    check.add_argument("--run", type=Path, required=True)
    gather = sub.add_parser("collect", help="从已停止写入的工作区提取收卷副本")
    gather.add_argument("--run", type=Path, required=True)
    gather.add_argument("--linux-collected", action="store_true", help="确认系统优化已完成 Linux 收卷")
    args = parser.parse_args()
    {"calibrate": automatic, "verify": automatic, "fetch": fetch, "plan": make_plan, "match": match, "prepare": prepare, "seal": seal,
     "collect": collect}[args.op](args)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, RuntimeError) as exc:
        sys.exit(f"未完成。请检查发行包、计划和本地条件。{exc}")
