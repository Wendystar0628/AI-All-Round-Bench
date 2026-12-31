"""运动会专用校准。控制器按进程树 CPU 秒配对，物理步单列墙钟。"""

import hashlib
import json
import math
from pathlib import Path
import re
from statistics import median
import subprocess
import sys


VERSION = "sports-meet-4-r8-cpu-v1"
EVENTS = ("obstacle", "bmx", "climb")
ROUNDS, STEPS, REQUESTS = 5, 500, 2000
PUBLIC = Path("statements/机器人运动控制/sports")
PAPER = PUBLIC.parent / "人形机器人运动会.md"
JUDGE = Path("grading/机器人运动控制")
KIT = Path("topics/十项高难")
HOST = ("orchestrator/topics/decathlonhard/grading/software_worker/winbox.py",
        "factory4/isolation/broker.py")
SDK = "sdk/controller_process.py"
ORIGINAL = {"init": 30., "base": 1., "frame": 0.005}
OLD_PYTHON = r"H:\AI_OneShot_Model\.oneshot\tools\python-sports\Scripts\python.exe"
TOOLS = Path(__file__).resolve().parent


def _require(test, message):
    if not test:
        raise ValueError(message)


def _files(root):
    _require(root.is_dir() and not root.is_symlink() and not root.is_junction(), f"缺目录或含链接 {root}")
    for path in sorted(root.iterdir()):
        _require(not path.is_symlink() and not path.is_junction(), f"材料中含链接 {path}")
        if path.name == "__pycache__" or path.suffix == ".pyc":
            continue
        if path.is_dir():
            yield from _files(path)
        else:
            yield path


def _sources(topic):
    """严格按可信发行目录列举，判卷不使用 work 下的任何可执行材料。"""
    for p in _files(topic / PUBLIC):
        yield KIT / p.relative_to(topic), p
    for name in ("official.py", "recheck.py", "preflight.py", "isolated.py", "scoring.py"):
        yield KIT / JUDGE / name, topic / JUDGE / name
    for name in HOST:
        yield Path(name), topic.parents[1] / name


def _identity(topic):
    digest = hashlib.sha256()
    files = list(_sources(topic)) + [(PAPER, topic / PAPER)]
    for name in ("auto_sports.py", "sports_control.py", "sports_probe.py", "limit.py"):
        files.append((Path("复测") / name, TOOLS / name))
    for key, path in files:
        _require(path.is_file() and not path.is_symlink(), f"缺少运动会原版材料 {path}")
        data = path.read_bytes()
        if path.suffix in {".py", ".txt", ".cmd", ".json", ".xml", ".md", ".csv"}:
            data = data.replace(b"\r\n", b"\n")
        digest.update(key.as_posix().encode() + b"\0" + hashlib.sha256(data).digest())
    return digest.hexdigest()


def _mask(cpus):
    _require(isinstance(cpus, list) and len(cpus) == 4
             and all(type(i) is int and 0 <= i < 64 for i in cpus) and len(set(cpus)) == 4,
             "运动会需要四个独立物理核上的四个逻辑处理器")
    return sum(1 << i for i in cpus)


def _save(path, value):
    with path.open("x", encoding="utf-8") as stream:
        json.dump(value, stream, indent=2, ensure_ascii=False, allow_nan=False)


def measure(topic, hw, row, folder, options):
    python = Path(options.sports_python or sys.executable).absolute()
    _require(python.is_file() and python.name.lower() == "python.exe",
             "请用 --sports-python 指定独立运动会虚拟环境的 python.exe")
    cpus, rate = row["cpus"], row.get("cpu_rate")
    mask = _mask(cpus)
    _require(sum(bool(set(cpus) & set(core["cpus"])) for core in hw["cores"]) == 4,
             "运动会核组与机器拓扑不匹配")
    fingerprint = _identity(topic)

    def take(mode, cpu_rate):
        out = folder.absolute() / mode
        out.mkdir()
        limits = out / "limits.json"
        # 裁判进程不限作答 CPU 份额，隔离控制器由原版 ControllerJob 独立限制 8 GiB。
        _save(limits, dict(task="sports", cpus=cpus, cpu_rate=cpu_rate,
                           memory_mib=8192 if mode == "practice" else None))
        command = [sys.executable, "-B", "-X", "utf8", str(TOOLS / "limit.py"), "--record",
                   str(limits), "--", str(python), "-I", "-B", "-X", "utf8",
                   str(TOOLS / "sports_probe.py"), str(topic), str(out), str(mask), mode]
        log = out / "probe.log"
        with log.open("xb") as target:
            done = subprocess.run(command, stdout=target, stderr=subprocess.STDOUT)
        _require(done.returncode == 0 and f"cpu_rate={cpu_rate or 'null'} " in
                 log.read_text(encoding="utf-8", errors="replace"),
                 f"运动会环境、隔离或采样未通过，检查 {log}")
        data = json.loads((out / "samples.json").read_bytes())
        _require(data["mask"] == mask, "采样核组有变动")
        return data

    result = take("judge", None)
    if rate is not None:
        practice = take("practice", rate)
        _require(result["versions"] == practice["versions"], "练习与判卷运行包不一致")
        for event in EVENTS:
            for sample, frame in zip(result["samples"][event], practice["samples"][event], strict=True):
                _require(sample["state"] == frame["state"] and frame["steps"] == STEPS, "限速前后物理状态不同")
                sample["judge_physics"] = sample["physics"]
                sample["physics"] = frame["physics"]
    _require(fingerprint == _identity(topic), "运动会采样期间发行材料被修改")
    result.update(version=VERSION, source=fingerprint, python=str(python), cpus=cpus, cpu_rate=rate)
    _summary(result)
    return result


def _summary(data):
    _require(data["version"] == VERSION and re.fullmatch("[a-f0-9]{64}", data["source"])
             and data["mask"] == _mask(data["cpus"]) and set(data["samples"]) == set(EVENTS),
             "运动会校准版本、核组或项目不符")
    for package, version in {"numpy": "2.2.6", "scipy": "1.15.3", "mujoco": "3.3.7"}.items():
        _require(data["versions"].get(package) == version, f"运动会运行包不匹配 {package}")
    summary, fingerprints, unstable = {}, {}, []
    for event in EVENTS:
        rows = data["samples"][event]
        _require(isinstance(rows, list) and len(rows) == ROUNDS + 1, "需要一轮预热和五轮完整记录")
        for row in rows:
            _require(row["steps"] == STEPS and row["requests"] == REQUESTS and
                     all(re.fullmatch("[a-f0-9]{64}", row[k]) for k in ("state", "output")),
                     "仿真步数、动作请求或结果摘要不符")
        stamps = {(r["state"], r["output"]) for r in rows}
        _require(len(stamps) == 1, f"{event} 重复运行的仿真状态或控制输出不一致")
        fingerprints[event] = stamps.pop()
        for field, ceiling in (("init", 30), ("action", 3 + 0.015 * REQUESTS), ("physics", 3600)):
            key = f"{field}-{event}"
            all_times = [r[field] for r in rows]
            _require(all(type(t) in (int, float) and 0 < t <= ceiling for t in all_times),
                     f"{key} 缺少有效的完整计时")
            times = all_times[1:]
            center = summary[key] = median(times)
            deviations = [abs(t / center - 1) for t in times]
            if center < 0.10 or median(deviations) > 0.08 or max(deviations) > 0.30:
                unstable.append(key)
    return summary, fingerprints, unstable


def _number(value):
    return f"{value:.9f}".rstrip("0").rstrip(".")


def _terms(budget):
    init, base, frame = (budget[k] for k in ("init", "base", "frame"))
    return (_number(init), f"练习为 {_number(base)}＋{_number(frame)}n 个 CPU 秒，"
            f"隔离评分为 {_number(3 * base)}＋{_number(3 * frame)}n 个 CPU 秒")


def derive(reference, local):
    measured, outputs, unstable = _summary(local)
    notes, validation = [], {"local_unstable": unstable}
    decision = dict(version=VERSION, source=local["source"], python=local["python"], cpus=local["cpus"],
                    applied=False, budget=dict(ORIGINAL), ratios={}, validation=validation, notes=notes)

    def finish(reason):
        notes.append(reason)
        init, formula = _terms(decision["budget"])
        decision["prompt"] = (f"每项控制器初始化上限 {init} 个 CPU 秒。第 n 次动作请求的累计预算，"
                              f"{formula}，n 从 1 开始。模拟钟、动作周期与无响应保护不变。")
        return decision

    if reference is None:
        return finish("未提供同版运动会参考实测，沿用原控制器预算。")
    baseline, expected, noisy = _summary(reference)
    if (reference["source"] != local["source"] or reference["versions"] != local["versions"]
            or expected != outputs):
        return finish("运行包、输入材料或控制输出不一致，未换算。先核查环境和物理状态。")
    rates = {key: baseline[key] / measured[key] for key in measured}
    bad = set(unstable + noisy)
    validation.update(reference_unstable=noisy, raw_ratios=rates)
    # 只有物理步进测的是作答环境墙钟。控制器在独立 Job 内计 CPU 秒。
    decision["ratios"] = {k: r for k, r in rates.items()
                          if k.startswith("physics-") and k not in bad and 0.5 <= r <= 2}
    if any(not key.startswith("physics-") for key in bad):
        return finish("初始化或控制器计时过短、波动超限，沿用原控制器预算。")
    fitted = {}
    for phase in ("init", "action"):
        training = [rates[f"{phase}-{event}"] for event in EVENTS[:2]]
        r = math.sqrt(math.prod(training))
        fitted[phase] = r
        # 攀岩混合调用只用于独立验证，两种拟合负载也必须分别接近。
        residuals = {event: rates[f"{phase}-{event}"] / r for event in EVENTS}
        validation[phase] = {"ratio": r, "work_ratios": residuals}
        if not (0.5 <= r <= 2 and all(1 / 1.15 <= x <= 1.15 for x in residuals.values())):
            return finish(f"{phase} 跨负载差异过大或超出换算范围，整组沿用原控制器预算。")
    decision["budget"] = {k: round(value / fitted["init" if k == "init" else "action"], 9)
                          for k, value in ORIGINAL.items()}
    decision["applied"] = decision["budget"] != ORIGINAL
    return finish("控制器预算按独立 CPU 秒换算。物理步只报告吞吐，判分仍使用原仿真时间。")


def _edit(data, pairs):
    for old, new in pairs:
        _require(data.count(old.encode()) == 1, f"运动会原版锚点有变动 {old}")
        data = data.replace(old.encode(), new.encode())
    return data


def _changes(decision):
    budget = decision["budget"]
    _require(set(budget) == set(ORIGINAL) and all(type(budget[k]) in (int, float)
             and value / 2 <= budget[k] <= value * 2 for k, value in ORIGINAL.items())
             and decision["applied"] is (budget != ORIGINAL), "运动会控制器预算无效")
    if decision["applied"]:
        for k, value in ORIGINAL.items():
            factor = decision["validation"]["init" if k == "init" else "action"]["ratio"]
            _require(budget[k] == round(value / factor, 9), f"{k} 预算与实测不符")
    python = decision["python"]
    _require(Path(python).is_absolute() and Path(python).name.lower() == "python.exe"
             and Path(python).is_file() and python.isascii() and python.isprintable()
             and not set(python) & set('"%!'), "运动会虚拟环境需要可用的英文短路径，避免特殊批处理字符")
    init, formula = _terms(budget)
    original = _terms(ORIGINAL)[1]
    cpu = ("4 个 CPU 性能核（每核 1 个逻辑处理器）", "4 个独立物理核（每核 1 个逻辑处理器）")
    edits = {
        "task.md": [cpu, ("初始化最多 30 个 CPU 秒", f"初始化最多 {init} 个 CPU 秒"), (original, formula),
                    ("初态、控制预算和判定规则。", "初态和判定规则，隔离评分的累计动作 CPU 预算为练习的 3 倍。")],
        "sports/data/rules.md": [cpu],
        "sports/data/interface.md": [
            cpu, ("初始化上限 30 个 CPU 秒", f"初始化上限 {init} 个 CPU 秒"), (original, formula)],
        "sports/data/environment.md": [
            cpu, ("初始化均限 30 个 CPU 秒", f"初始化均限 {init} 个 CPU 秒"),
            (OLD_PYTHON, python.replace("'", "''"))],
        "sports/view.cmd": [(OLD_PYTHON, python)],
    }
    if decision["applied"]:
        edits["sports/" + SDK] = [
            ("INIT_CPU = 30.", f"INIT_CPU = {init}"),
            ("CPU_BASE = 1.", f"CPU_BASE = {_number(budget['base'])}"),
            ("CPU_FRAME = .005", f"CPU_FRAME = {_number(budget['frame'])}"),
            ("initialization exceeded 30 CPU seconds", f"initialization exceeded {init} CPU seconds")]
    return edits


def _render(topic, decision):
    _require(decision["version"] == VERSION and decision["source"] == _identity(topic),
             "运动会材料或校准工具已变化")
    edits = _changes(decision)
    mask = _mask(decision["cpus"])
    paper = (topic / PAPER).read_bytes()
    yield Path("work/task.md"), paper, _edit(paper, edits["task.md"])
    for key, source in _sources(topic):
        original = data = source.read_bytes()
        if key.is_relative_to(KIT / PUBLIC):
            rel = Path("sports") / key.relative_to(KIT / PUBLIC)
            if rel.as_posix() in edits:
                changed = _edit(data, edits[rel.as_posix()])
                if rel.as_posix() == "sports/" + SDK:
                    data = changed
            else:
                changed = original
            yield Path("work") / rel, original, changed
        elif key == KIT / JUDGE / "official.py":
            # 让原判卷程序在恢复一轮前同时核对预算，杜绝新旧单项混用。
            anchor = 'submission="answer", isolation="AppContainer"'
            budget = {k: decision["budget"][k] for k in ORIGINAL}
            stamp = anchor + f", controller_budget={budget!r}, calibration_source={decision['source']!r}"
            data = _edit(data, [(anchor, stamp)])
        yield Path("judge") / key, None, data
    config = {"task": "sports", "cpus": decision["cpus"], "memory_mib": None, "cpu_rate": None}
    yield Path("judge/limits.json"), None, json.dumps(config, indent=2).encode()
    config = dict(mask=mask, python=decision["python"], budget=decision["budget"], version=VERSION)
    yield Path("judge/sports.json"), None, json.dumps(config, indent=2, sort_keys=True).encode()


def _safe(root, path):
    return (path.is_file() and not path.is_symlink() and path.stat().st_nlink == 1
            and path.resolve().is_relative_to(root.resolve()))


def apply(topic, run, decision):
    work = run / "work"
    _require(not (run / "issued.json").exists() and not (run / "judge").exists()
             and work.is_dir() and not work.is_junction() and not work.is_symlink()
             and not work.resolve().is_relative_to(topic.resolve()), "请使用独立的新卷目录")
    updates = []
    for key, original, data in _render(topic, decision):
        path = run / key
        if original is not None:
            _require(_safe(work, path) and path.read_bytes() == original, f"运动会发卷原件有变动 {key}")
        if data != original:
            updates.append((path, original, data))
    (run / "judge").mkdir()
    for path, original, data in updates:
        path.parent.mkdir(exist_ok=True, parents=True)
        with path.open("xb" if original is None else "wb") as stream:
            stream.write(data)
    return [
        "运动会裁判副本在 judge/topics/十项高难/grading/机器人运动控制。"
        "判卷时只用 judge/limits.json 选核，保留隔离控制器自己的 8 GiB 限额。",
        f"在同一非提权环境按《运动会校准》执行 preflight.py，核组掩码为 {_mask(decision['cpus'])}。"
        "收卷后使用副本的 official.py 和 recheck.py，核对回执 controller_budget。"]


def _except_answer_time(data):
    """只还原 answer_time 会改写的作答时间短语，其余文字逐字核对。"""
    text = data.decode("utf-8")
    for pattern, original in (
        (r"三项作答共用 \d+ 分钟", "三项作答共用 2 小时（120 分钟）"),
        (r"半程只提醒“剩余 \d+ 分(?:钟| 30 秒)”", "半程只提醒“剩余 60 分钟”"),
        (r"\*\*开发资源。\*\* \d+ 分钟内", "**开发资源。** 120 分钟内"),
        (r"三项共用 \d+ 分钟作答时间", "三项共用 120 分钟作答时间"),
    ):
        text = re.sub(pattern, original, text)
    return text.encode("utf-8")


def verify(topic, run, decision):
    """静态检查，作答总时长单独处理。"""
    errors = []
    try:
        actual_judge = {p.relative_to(run) for p in _files(run / "judge")}
        expected_judge = set()
        for key, original, expected in _render(topic, decision):
            if original is None:
                expected_judge.add(key)
            path = run / key
            if not _safe(run / key.parts[0], path):
                errors.append(f"运动会文件缺失或为链接 {key}")
                continue
            actual = path.read_bytes()
            if key in (Path("work/task.md"), Path("work/sports/data/rules.md")):
                actual = _except_answer_time(actual)
            if actual != expected:
                errors.append(f"运动会文件与校准计划不符 {key}")
        if actual_judge != expected_judge:
            errors.append("运动会判卷目录不完整或包含额外文件")
    except (OSError, ValueError, KeyError, TypeError, ArithmeticError) as exc:
        errors.append(f"运动会静态核验失败 {exc}")
    return errors
