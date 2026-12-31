"""底层系统性能优化判卷。正式、独立验证均经同一套预检和逐例对照。"""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from measurement import build, digest, ext4, read, save, stage_run
from scoring import NAMES, RELEASE, check, paper, paper_sensitivity, pending_items, stage_score
from live_pairs import POLICY

DISK = Path("/var/tmp/exo/v6")  # 与已发盘中的绝对路径保持一致


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("root", help="显示评分盘在 Linux 上的安装路径")
    for action in ("verify", "run"):
        cmd = sub.add_parser(action)
        cmd.add_argument("--config", type=Path, default=DISK / "aa/frozen.json")
        cmd.add_argument("--materials", type=Path, default=DISK / "paper")
        if action=="run":
            for key in ("work","submission"):
                cmd.add_argument("--"+key, type=Path, required=True)
            cmd.add_argument("--blind",action="store_true")
            cmd.add_argument("--unpacked",action="store_true")
    return parser.parse_args()


def windows(args, entry=__file__):
    cmd = ["wsl.exe", "-d", "Ubuntu", "-u", "root", "--exec"]

    def linux(path):
        if not path.drive and path.root:
            return path.as_posix()
        return subprocess.check_output([*cmd, "wslpath", "-u", str(path.resolve())],
                                       encoding="utf-8").strip()

    # Cap only the judge's own page cache and truth buffers. Each submission is in its own unit.
    argv = [*cmd, "systemd-run", "--quiet", "--scope", "-p", "MemoryHigh=18G", "-p",
            "MemoryMax=21G", "-p", "MemorySwapMax=0",
            "/usr/bin/python3", "-I", "-B", linux(Path(entry)), args.action]
    for key, value in vars(args).items():
        if key == "action" or value is False or value is None:
            continue
        argv.append("--" + key.replace("_", "-"))
        if value is not True:
            argv.append(linux(value) if isinstance(value, Path) else str(value))
    return subprocess.call(argv)


def answers(root, unpacked=False):
    """默认只认两份 tar。解包输入必须显式指明，避免读取发卷模板。"""
    projects = root.resolve(strict=True)/"projects"
    files = {}
    for task in NAMES:
        p = projects/task/("answer" if unpacked else "answer.tar")
        if p.is_dir() if unpacked else p.is_file():
            files[task] = digest(p)
    return {"tar": not unpacked, "files": files}


def restore(task, root, work, inputs):
    if not inputs["tar"]:
        return root.resolve()
    from delivery import restore as unpack
    target = work/task/"restored"
    if not target.exists():
        unpack(root.resolve(), target, tasks=(task,))
    return target


def stage_report(task, stage, spec, record):
    status = record["status"]
    result = {"status": status, "attempt": record["attempt"]}
    if status != "valid":
        result["reason"] = record["reason"]
    if status == "partial":
        check(spec.get("case_scoring"), "未配置逐例计分")
        result["cases"] = [
            {key: row[key] for key in ("id", "status", "reason") if key in row}
            for row in record["cases"]]
    if status in ("valid", "partial"):
        result.update(stage_score(task, stage, record, spec["params"]))
    elif status == "invalid":
        result["points"] = 0
    else:
        check(status in ("pending", "invalid_task"), "场次状态异常")
    return result


def run_task(task, plan, kit, inputs, args, cpus):
    directory = args.work/task
    info = {}
    if task not in inputs["files"]:
        return dict(status="invalid_task", reason="未提交")
    reused = (directory/"build"/"record.json").is_file()
    settled = {s for s in plan["stages"] if (directory/s/"record.json").is_file()}
    check(reused or (not settled and not any(directory.glob("*/instances/*/record.json"))),
          "已有场测但缺少原构建记录，须先恢复原件")
    answers_root = restore(task, args.submission, args.work, inputs)
    answer = answers_root/"projects"/task/"answer"
    row, out = build(task, answer, kit, cpus, directory/"build")
    info = {"build": row["attempt"]}
    if row["status"] != "valid":
        check(row["status"] in ("pending", "invalid_task"), "构建状态异常")
        return dict(info, status=row["status"], reason=row["reason"])
    if reused and settled != plan["stages"].keys():
        check(out.is_dir() and digest(out) == row["artifact"], "补测所需的原构建产物缺失或已变化")
    stages = {}
    for s, spec in plan["stages"].items():
        try:
            record = stage_run(task, s, spec, out, kit, Path(plan["cases"]), cpus, directory/s)
            stages[s] = stage_report(task, s, spec, record)
        except Exception as exc:
            # 汇总故障也要继续其他独立场。已有原始记录时续接只重算，不重测。
            stages[s] = dict(status="pending", reason=f"{type(exc).__name__}: {exc}")
        if stages[s]["status"] == "invalid_task":
            return dict(info, status="invalid_task", reason=stages[s]["reason"], stages=stages)
    return dict(info, status="done", stages=stages)


def run(args, config, kits, inputs):
    work = args.work
    final = work/"score.json"
    progress = work/"summary.json"
    if final.exists():
        prior = read(progress)
        issued = read(final).get("metrics",{})
        check(all(prior.get(k)==issued.get(k)==v for k,v in dict(RELEASE, comparison=POLICY).items()),
              "总分与本轮计量策略不符")
        check(not pending_items(prior["tasks"]), "已签发成绩缺少结案依据")
        print(final)
        return 0
    reports = {}
    summary = {**RELEASE, "tasks": reports, "pending": {},
               "comparison":config.get("comparison")}
    # 首轮结束后只为题方故障补一次。build 和 stage_run 复用同目录的已结案记录。
    todo = list(config["tasks"])
    for attempt in range(2):
        for task in todo:
            try:
                reports[task] = run_task(task, config["tasks"][task], kits[task], inputs, args, config["cpus"])
            except Exception as exc:
                reports[task] = dict(status="pending", reason=f"{type(exc).__name__}: {exc}")
            summary["pending"] = pending_items(reports)
            save(progress, summary)
            if not pending_items({task:reports[task]}):
                points=sum(s.get("points",0) for s in reports[task].get("stages",{}).values())
                if reports[task]["status"]=="invalid_task":
                    points=0
                print(f"{NAMES[task]} 已结案，合卷贡献 {points/2:.3f}/50，完整回执另行签发",flush=True)
        if not summary["pending"]:
            break
        if attempt == 0:
            print("裁判故障，补测：", summary["pending"], flush=True)
            todo = [t for t in todo if pending_items({t: reports[t]})]
    if summary["pending"]:
        print(f"未出分，排除故障后在原目录续接：{summary['pending']}，见 {progress}", file=sys.stderr)
        return 2
    score = paper(reports)
    score["metrics"].update(scope="probe" if args.blind else "standard", comparison=POLICY)
    save(progress, dict(summary, sensitivity=paper_sensitivity(reports)))
    save(final, score)
    print(json.dumps({k: score[k] for k in ("score", "items", "complete")}, ensure_ascii=False))
    return 0


def grade(args):
    """正式与盲测判卷。做完的场次从检查点取用，没做完的接着测。"""
    check(args.submission is not None and not getattr(args,"baseline",False), "判卷必须指定本次收卷，不得改用原版")
    config = read(args.config)
    check(args.blind or (config.get("mode") == "frozen" and
                        not (args.materials.resolve().parent / "local-paper.json").exists()),
          "本机新卷仅供独立复测，请使用 --blind 并单独保存结果")
    check(all(config.get(k)==v for k,v in RELEASE.items()) and
          config.get("comparison")==POLICY and all(
              spec.get("params",{}).get("comparison")==POLICY
              for part in config["tasks"].values() for spec in part["stages"].values()),
          "题目与各场临场计量策略不一致")
    kits = {t: ext4(args.materials/"projects"/t/"kit") for t in config["tasks"]}
    args.work.mkdir(parents=True, mode=0o700, exist_ok=True)
    args.work = ext4(args.work)
    inputs = answers(args.submission, args.unpacked)
    receipt = args.work/"receipt.json"
    identity = dict(inputs=inputs, blind=args.blind, config_digest=digest(args.config),
                    comparison=config.get("comparison"))
    if receipt.exists():
        check(read(receipt)==identity, "续接的计量策略、答卷、用途或标尺不一致")
    else:
        check(not any(args.work.iterdir()), "工作目录已有记录但缺少本轮收卷凭据")
        save(receipt, identity)
    return run(args, config, kits, inputs)


def main(entry):
    args = arguments()
    if args.action == "root":
        print(DISK.as_posix())
        return 0
    if os.name == "nt":
        return windows(args, entry)
    from freeze import verify
    verify(args.config, args.materials)
    if args.action=="verify":
        print("标尺、分档、满分构造和发卷材料已核对")
        return 0
    check(sys.platform == "linux" and os.geteuid() == 0, "须在 Linux 评分环境以 root 运行")
    import fcntl
    with Path("/run/lock/extreme-opt.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX | fcntl.LOCK_NB)
        return grade(args)
