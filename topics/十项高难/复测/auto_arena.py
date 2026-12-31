"""为新外部卷准备双艇竞速的作答、练习与独立评分副本。不会修改原卷或已有答卷。"""

from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path
import re
import shutil

import racing_bots
import racing_probe


PUBLIC = Path("statements/算法对抗")
GRADING = Path("grading/算法对抗")
RACE = GRADING / "双艇竞速"
PANEL = ("tejas", "matsearch", "matv4", "mattsoh", "nova101", "novapod")
BOTS = (*PANEL, "A", "B")
BASE = {"first_cpu_ms": 1000, "step_cpu_ms": 75, "first_wall_ms": 5000, "step_wall_ms": 1000}
KINDS = ("cpu", "wall", "search", "hybrid")
PHASES = ("first", "step")
SCHEMA = "arena-pair-v14-local-1"


def _require(ok, message):
    if not ok:
        raise ValueError(message)


def _read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def _digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def _placement(cpus, workers, distro):
    _require(type(workers) is int and 1 <= workers <= 6 and isinstance(cpus, list)
             and all(type(i) is int and i >= 0 for i in cpus)
             and len(cpus) == len(set(cpus)) == 2 * workers, "每局须预留两个不同的 WSL 处理器")
    _require(isinstance(distro, str) and re.fullmatch(r"\w[\w. +()-]*", distro),
             "请核对 WSL 发行版名称")


def measure(topic: Path, hw: dict, row: dict, folder: Path, options) -> dict:
    """计时由同版 WSL 专用探针完成。Windows 核号不传给 Linux。"""
    raw = racing_probe.measure(topic, folder, options.distro)
    racing_probe.validate(raw)
    _placement(raw["cpus"], raw["workers"], options.distro)
    return {"schema": SCHEMA, "distro": options.distro, "probe": raw,
            "answer_windows_cpus": row["cpus"]}


def _budgets(ratios):
    if not ratios:
        return dict(BASE), {}
    _require(isinstance(ratios, dict) and set(ratios) == {f"{k}_{p}" for k in KINDS for p in PHASES}
             and all(type(r) in (int, float) and math.isfinite(r) and r > 0 for r in ratios.values()),
             "双艇校准速率不完整或无效")
    limits = {f"{p}_{k}_ms": round(BASE[f"{p}_{k}_ms"] / ratios[f"{k}_{p}"], 3)
              for k in ("cpu", "wall") for p in PHASES}
    _require(all(math.isfinite(x) and x > 0 for x in limits.values()), "双艇校准时限无效")
    bots = {k: {p: ratios[f"{k}_{p}"] for p in PHASES} for k in ("search", "hybrid")}
    targets = racing_bots.budgets(bots)
    for p in PHASES:
        required = max(limits[f"{p}_cpu_ms"], *(targets[name]["local_ms"][p] for name in BOTS))
        _require(limits[f"{p}_wall_ms"] > required, "墙钟保护短于选手或对手的计算预算，请检查负载和核组再测")
    return limits, bots


def _budget_text(limits):
    return (f"首回合 CPU 预算 {limits['first_cpu_ms']} 毫秒，之后每回合 {limits['step_cpu_ms']} 毫秒。"
            f"墙钟上限首回合 {limits['first_wall_ms']} 毫秒，之后每回合 {limits['step_wall_ms']} 毫秒。")


def _holdout(validation):
    """留出轨迹只否决整套换算，不参与拟合或逐项挑选最有利的倍率。"""
    predicted = validation["ratios"]
    residuals = validation["holdout_over_prediction"]
    _require(set(predicted) == set(residuals) and all(math.isfinite(x) and x > 0
             for x in residuals.values()), "留出轨迹倍率无效")
    # 乘回用于训练的速率，即可恢复留出轨迹在原预算下的工作量比。
    before = [abs(math.log(predicted[k]) + math.log(residuals[k])) for k in predicted]
    after = [abs(math.log(residuals[k])) for k in predicted]
    return {"original_max_log_gap": max(before), "adjusted_max_log_gap": max(after),
            "original_mean_log_gap": math.fsum(before) / len(before),
            "adjusted_mean_log_gap": math.fsum(after) / len(after),
            "accepted": max(after) <= max(before) + 1e-12 and math.fsum(after) <= math.fsum(before) + 1e-12}


def derive(reference: dict | None, local: dict) -> dict:
    for item in ([local] if reference is None else [reference, local]):
        _require(isinstance(item, dict) and item.get("schema") == SCHEMA, "双艇专用测量版本不符")
        racing_probe.validate(item["probe"])
    data = local["probe"]
    cpus, jobs = data["cpus"], data["workers"]
    _placement(cpus, jobs, local["distro"])
    notes = list(data.get("notes", []))
    applied = reference is not None
    if applied:
        ref = reference["probe"]
        validation = racing_probe.differences(ref, data)
        if not validation["same_binary"]:
            notes.append("两机的探针编译产物不同，请核对工具链与留出误差。")
        if not validation["same_workers"]:
            notes.append("两机的计时并发不同，请核对独立赛的计时和胜负差异。")
        ratios = validation["ratios"]
        _require(ratios, "缺少双艇专用速率")
        _budgets(ratios)
        validation["comparison"] = _holdout(validation)
        if not validation["comparison"]["accepted"]:
            notes.append("留出轨迹的最大或平均偏差增大，整套恢复原预算和原对手，不重选倍率。")
            applied, ratios = False, {}
        elif all(v == 1.0 for v in ratios.values()):
            notes.append("各项实测倍率均为 1，保留原预算和原程序。")
            applied, ratios = False, {}
        else:
            notes.append("按首回合和常规回合分别换算选手 CPU、墙钟和两类对手搜索时间。需独立赛验证。")
    else:
        ratios, validation = {}, {}
        notes.append("没有配对的双艇专用参考样本，本卷沿用原预算和原程序。")
    limits, bot_ratios = _budgets(ratios)
    practice = cpus[:6]
    prompt = ("双艇竞速使用本地时限。" + _budget_text(limits) +
              "练习与判卷一致。程序内部若自行计时，请按本卷数值设置并为输入输出留余量。"
              f"练习使用 WSL 编号 {','.join(map(str, practice))}，计入合卷共享资源。")
    return {"schema": SCHEMA, "applied": applied, "notes": notes, "ratios": ratios, "validation": validation,
            "distro": local["distro"], "cpus": cpus, "workers": jobs, "practice_cpus": practice,
            "limits": limits, "bot_ratios": bot_ratios, "prompt": prompt}


def _check(decision):
    _require(decision["schema"] == SCHEMA and isinstance(decision["ratios"], dict)
             and isinstance(decision["validation"], dict) and decision["applied"] is bool(decision["ratios"]),
             "双艇校准标记与测量状态不符")
    record = decision["validation"]
    used = {}
    if record:
        _require(record["comparison"] == _holdout(record), "双艇留出校验结果不符")
        if record["comparison"]["accepted"] and any(v != 1.0 for v in record["ratios"].values()):
            used = record["ratios"]
    _require(used == decision["ratios"], "双艇速率和验证记录不符")
    _placement(decision["cpus"], decision["workers"], decision["distro"])
    _require(decision["practice_cpus"] == decision["cpus"][:6], "双艇练习核组不符")
    _require((decision["limits"], decision["bot_ratios"]) == _budgets(decision["ratios"]),
             "双艇预算与测得速率不符")


def _edit(path, *edits):
    text = path.read_text(encoding="utf-8")
    for old, new in edits:
        _require(text.count(old) == 1, f"双艇模板已变动，请检查 {path.name} 的 {old[:50]!r}")
        text = text.replace(old, new)
    path.write_text(text, encoding="utf-8", newline="\n")


def _regular(path):
    _require(not path.is_symlink() and not path.is_junction(), f"双艇副本不接受链接或联接点 {path}")


def _copy(source, target):
    _regular(source)
    if source.is_dir():
        target.mkdir(parents=True)
        for child in source.iterdir():
            if child.name not in ("__pycache__", ".git", "runs") and child.suffix != ".pyc":
                _copy(child, target / child.name)
    else:
        _require(source.is_file(), f"缺少双艇合卷材料 {source}，请先补齐发行依赖")
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)


def _snapshot(root):
    items = {}
    for path in sorted(root.rglob("*")):
        _regular(path)
        if path.is_file() and "__pycache__" not in path.parts and path.suffix != ".pyc":
            items[path.relative_to(root).as_posix()] = _digest(path)
    return items


# Linux 的线程亲和性由其启动的裁判和两席进程继承。每个并发赛位使用不同的一对虚拟核。
def _affinity(cpus):
    return f"""import os
from queue import SimpleQueue

_pairs = SimpleQueue()
_pool = {cpus!r}
if not set(_pool) <= os.sched_getaffinity(0):
    raise SystemExit('WSL 处理器分配已经变化，请重新准备复测')
os.sched_setaffinity(0, _pool)
for _i in range(0, len(_pool), 2):
    _pairs.put(_pool[_i:_i+2])

def _pin_pair():
    pair = _pairs.get_nowait()
    os.sched_setaffinity(0, pair)
    if os.sched_getaffinity(0) != set(pair):
        raise RuntimeError('WSL 赛位核组未生效')
"""


def _practice(public, decision):
    limits = decision["limits"]
    cpus = decision["practice_cpus"]
    jobs = len(cpus) // 2
    command = f"wsl.exe -d '{decision['distro']}' --exec python3"
    _edit(public / "racing.md",
          ("首回合 CPU 预算 1000 毫秒，之后每回合 75 毫秒。", _budget_text(limits)),
          ("练习用 WSL 的默认 Linux 发行版运行", f"练习用 WSL 的 {decision['distro']} 发行版运行"),
          ("wsl.exe --exec python3", command))
    racing = public / "racing"
    _edit(racing / "RULES.md",
          ("首回合 CPU | 1000 ms", f"首回合 CPU | {limits['first_cpu_ms']} ms"),
          ("其余每回合 CPU | 75 ms", f"其余每回合 CPU | {limits['step_cpu_ms']} ms"),
          ("每回合墙钟 | 首回合 5 s，其余 1 s",
           f"每回合墙钟 | 首回合 {limits['first_wall_ms']} ms，其余 {limits['step_wall_ms']} ms"))
    _edit(racing / "README.md", ("wsl.exe --exec python3", command),
          ("--pairs 6 --jobs 2", f"--pairs 6 --jobs {min(2, jobs)}"),
          ("每局占用两个处理器，并行过多会让计时变差。",
           f"每局占用两个处理器，本卷最多 {jobs} 局并行，使用 WSL 编号 {','.join(map(str, cpus))}。"),
          ("陪练不限时。", "陪练不受选手 CPU 判负线限制，仍有墙钟保护。"))
    _edit(racing / "play.py",
          ("def main():", _affinity(cpus) + "\ndef main():"),
          ("args = ap.parse_args()", "args = ap.parse_args()\n"
           f"    if not 1 <= args.jobs <= {jobs}: ap.error('本机练习并发须在 1 到 {jobs} 之间')\n"
           "    for key in ('MPR_TIME_MS','MPR_MODE','MPR_PARAMS','MPR_SHARED_BOOST'):\n"
           "        os.environ.pop(key, None)"),
          ("ThreadPoolExecutor(args.jobs)", "ThreadPoolExecutor(args.jobs, initializer=_pin_pair)"))


# 保留对手、赛道与评分内核。复用已有赛果前，确认答卷和部署材料仍属同一轮。
_GUARD = """
def _local_run(answer, out):
    import hashlib
    def digest(path):
        with path.open('rb') as f:
            return hashlib.file_digest(f, 'sha256').hexdigest()
    judge = HERE.parents[1]
    run = judge.parent
    if answer != run/'submission/answer':
        raise ValueError('仅接受本轮 collect 的 submission/answer，不得套用旧卷')
    if any(out.is_relative_to(run / folder) for folder in ('work', 'judge', 'submission')):
        raise ValueError('结果不得写入作答、裁判或收卷目录')
    config = judge / 'arena.json'
    receipt = read(run / 'collected.json')
    issued = run / 'issued.json'
    record = run / 'record.json'
    seal = read(issued)
    if (receipt['task'] != 'arena' or receipt['issued_sha256'] != digest(issued) or
            seal['controls']['record.json'] != digest(record) or
            read(record)['judge_artifacts']['judge/arena.json'] != digest(config) or
            seal['files']['racing/config.json'] != digest(judge / 'statements/算法对抗/racing/config.json')):
        raise ValueError('发卷与收卷记录或双艇预算不同')
    setup = read(config)
    for p, expected in setup['files'].items():
        if digest(judge / p) != expected:
            raise ValueError('裁判副本已变动 ' + p)
    files = sorted([*answer.glob('player/*.java'), *answer.glob('racing/player.cpp')])
    sources = {p.relative_to(run/'submission').as_posix():digest(p) for p in files}
    if sources != receipt['files']:
        raise ValueError('收卷后的答卷文件已改变')
    stamp = dict(config=digest(config), issued=receipt['issued_sha256'], sources=sources)
    marker = out / 'arena-origin.json'
    if marker.exists():
        if read(marker) != stamp:
            raise ValueError('答卷、轮次或校准条件不同，不能复用赛果')
    else:
        if out.exists() and any(out.iterdir()):
            raise ValueError('不能沿用没有本轮标记的结果')
        out.mkdir(parents=True, exist_ok=True)
        with marker.open('x', encoding='utf-8') as f:
            json.dump(stamp, f, indent=2)
    return dict(applied=setup['applied'], config_sha256=stamp['config'])

"""


def _runner(judge, decision):
    cpus = decision["cpus"]
    jobs = decision["workers"]
    # 位置参数逐项传递。仅在 WSL 内用 root 调用受信裁判，参赛程序仍由原沙箱限制。
    prefix = ["wsl.exe", "-d", decision["distro"], "-u", "root", "--cd", "/tmp",
              "--exec", "/usr/bin/python3", "-E", "-s", "-B"]
    _edit(judge / GRADING / "joint.py",
          ("['wsl.exe','-d','Ubuntu','--exec','python3','-B',mounted(RACING/'judge.py'),",
           repr(prefix)[:-1] + ", mounted(RACING/'judge.py'),"),
          ("def run(answer, out):", _GUARD + "\ndef run(answer, out):\n    local = _local_run(answer, out)"),
          ("ThreadPoolExecutor(2) as pool:  # 两部分同时跑",
           "ThreadPoolExecutor(1) as pool:  # 本地复测分开两组比赛，避免 Java 抢占计时核"),
          ("'-Dpaint.jobs=6'", f"'-Dpaint.jobs={jobs}'"),
          ("metrics=dict(paper_version=", "metrics=dict(local_arena=local, paper_version="))
    _edit(judge / RACE / "judge.py",
          ("JOBS = 6", f"JOBS = {jobs}\n" + _affinity(cpus)),
          ("ThreadPoolExecutor(JOBS)", "ThreadPoolExecutor(JOBS, initializer=_pin_pair)"))


def _stage(topic, judge, decision):
    """只复制运行所需文件。已恢复的公开陪练也供参考端独立验证使用。"""
    for rel in (PUBLIC / "Battlecode2025/engine/offline.args",
                PUBLIC / "Battlecode2025/engine/battlecode25-java-3.1.0.jar",
                *(GRADING / "涂色大战/bots" / f"{name}.jar" for name in
                  ("TheKragle", "podemice", "PlaceholderName2", "Caterpillow",
                   "confused", "JustWokeUp", "OldButGold"))):
        _require((topic / rel).is_file(), f"缺少涂色合卷材料 {rel}")
    for rel in (PUBLIC / "racing", PUBLIC / "racing.md", PUBLIC / "Battlecode2025/engine",
                PUBLIC / "Battlecode2025/Battle.java", PUBLIC / "Battlecode2025/maps.txt",
                GRADING / "Grade.java", GRADING / "joint.py",
                GRADING / "涂色大战/bots", GRADING / "涂色大战/schedule.csv",
                *(RACE / name for name in ("judge.py", "common.py", "rating.py", "baselines.json", "seeds.json")),
                *(RACE / "bin" / name for name in (*PANEL, "arena", "launch"))):
        _copy(topic / rel, judge / rel)
    config = judge / PUBLIC / "racing/config.json"
    cfg = _read(config)
    _require(all(cfg["limits"][key] == value for key, value in BASE.items()), "原卷双艇预算已变")
    if decision["applied"]:
        cfg["limits"].update(decision["limits"])
        config.write_text(json.dumps(cfg, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    _practice(judge / PUBLIC, decision)
    _runner(judge, decision)
    bins = judge / RACE / "bin"
    if decision["applied"]:
        return racing_bots.build_all(topic, judge / PUBLIC, bins,
                                     decision["bot_ratios"], decision["distro"])["bots"]
    for name in ("A", "B"):
        _copy(judge / PUBLIC / "racing/sparring" / name, bins / name)
    result = {}
    for name in BOTS:
        original = _digest(bins / name)
        result[name] = {"original_binary_sha256": original, "binary_sha256": original, "rebuilt": False}
    return result


HANDOUT = ("racing.md", "racing/README.md", "racing/RULES.md", "racing/play.py", "racing/config.json",
           "racing/sparring/A", "racing/sparring/B")


def apply(topic: Path, run: Path, decision: dict) -> list[str]:
    """只接受主持流程刚复制的未作答新卷。没有专用基线时保留原程序和原预算。"""
    _check(decision)
    work, judge = run / "work", run / "judge"
    _require(not run.resolve().is_relative_to(topic.resolve()), "双艇副本不能位于专题源目录")
    for directory in (run, work, work / "racing", work / "racing/sparring"):
        _regular(directory)
    _require(not (work / "answer").exists() and not (work / "racing/runs").exists()
             and not (run / "submission").exists() and not (run / "issued.json").exists(),
             "不能给已封卷、作答或练习过的卷更换预算")
    for name in (*HANDOUT, "racing/racing.hpp", "racing/tools/arena"):
        file = work / name
        _regular(file)
        _require(file.is_file() and file.stat().st_nlink == 1 and
                 _digest(file) == _digest(topic / PUBLIC / name), f"发卷副本与原卷不符 {name}")
    judge.mkdir()
    bots = _stage(topic, judge, decision)
    deploy = {k: decision[k] for k in ("schema", "applied", "ratios", "limits", "bot_ratios",
                                       "cpus", "workers", "distro", "practice_cpus")}
    deploy.update(bots=bots, files=_snapshot(judge))
    with (judge / "arena.json").open("x", encoding="utf-8") as f:
        json.dump(deploy, f, ensure_ascii=False, indent=2, allow_nan=False)
        f.write("\n")
    # 每项都从同一个隔离副本同步，无需访问或改写参赛源码。
    for name in HANDOUT:
        shutil.copyfile(judge / PUBLIC / name, work / name)
    return [f"双艇练习使用 WSL {decision['distro']}，核组 {decision['practice_cpus']}。"
            "核对 Windows 与 Linux 合计限额。评分时不要同时跑重任务。",
            f"收卷后使用 {judge / GRADING / 'joint.py'}，仅把 work/ 交给选手。"]


def verify(topic: Path, run: Path, decision: dict) -> list[str]:
    """只读检查部署材料，禁止在此调用编译器、探针、对局或答卷。"""
    try:
        _check(decision)
        work, judge = run / "work", run / "judge"
        for path in (work, judge, work / "racing", work / "racing/sparring"):
            _regular(path)
        record = _read(judge / "arena.json")
        _require(all(record[key] == decision[key] for key in (
            "schema", "applied", "ratios", "limits", "bot_ratios", "cpus", "workers", "distro",
            "practice_cpus")), "双艇部署与校准决定不同")
        files = _snapshot(judge)
        files.pop("arena.json")
        _require(files == record["files"], "双艇隔离裁判或部署材料发生变化")
        for name in (*HANDOUT, "racing/racing.hpp", "racing/tools/arena"):
            _regular(work / name)
            if name == "racing.md":
                # 总作答时长由上层单独填入。其余内容必须与部署的本地说明一致。
                actual = (work / name).read_text(encoding="utf-8")
                restored = re.sub(r"与《涂色大战》共用 \d+ 分钟", "与《涂色大战》共用 120 分钟", actual, count=1)
                _require(_budget_text(decision["limits"]) in actual and
                         restored == (judge / PUBLIC / name).read_text(encoding="utf-8"),
                         "双艇分题说明与本机预算或部署说明不同")
            else:
                _require(_digest(work / name) == files[(PUBLIC / name).as_posix()], f"练习与判卷不符 {name}")
        expected = _read(topic / PUBLIC / "racing/config.json")
        expected["limits"].update(decision["limits"])
        _require(_read(work / "racing/config.json") == expected, "双艇练习或裁判预算不符")
        for name in ("baselines.json", "seeds.json", "rating.py", "common.py", "bin/arena", "bin/launch"):
            _require(_digest(topic / RACE / name) == files[(RACE / name).as_posix()], f"双艇冻结材料不同 {name}")
        if decision["applied"]:
            racing_bots.verify_sources(topic, decision["bot_ratios"], record["bots"])
        for name in BOTS:
            origin = PUBLIC / "racing/sparring" if name in ("A", "B") else RACE / "bin"
            bot = record["bots"][name]
            _require(bot["original_binary_sha256"] == _digest(topic / origin / name)
                     and bot["binary_sha256"] == files[(RACE / "bin" / name).as_posix()],
                     f"双艇对手程序或基准不符 {name}")
            if not decision["applied"]:
                _require(bot["binary_sha256"] == bot["original_binary_sha256"], f"未校准的程序已改变 {name}")
            if name in ("A", "B"):
                _require(bot["binary_sha256"] == _digest(work / "racing/sparring" / name),
                         f"双艇陪练不同步 {name}")
    except (ValueError, OSError, KeyError, TypeError, OverflowError) as exc:
        return [f"双艇复核失败，{exc}"]
    return []
